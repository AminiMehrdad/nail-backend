import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma, UserRole } from '@prisma/client';
import { AvailabilityService } from '../availability/availability.service';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  AppointmentQueryDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
} from './dto/appointment.dto';
type Actor = { id: string; role: UserRole };
const include = {
  customer: { select: { id: true, name: true, phoneNumber: true } },
  employee: { select: { id: true, name: true, phoneNumber: true } },
  service: true,
} as const;
@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly inventory: InventoryService,
  ) {}
  async create(dto: CreateAppointmentDto, actor: Actor) {
    if (actor.role === UserRole.EMPLOYEE)
      throw new ForbiddenException('Employees cannot create appointments');
    const customerId =
      actor.role === UserRole.CUSTOMER ? actor.id : dto.customerId;
    if (!customerId) throw new BadRequestException('customerId is required');
    const customer = await this.prisma.user.findFirst({
      where: { id: customerId, role: UserRole.CUSTOMER, isActive: true },
    });
    if (!customer) throw new NotFoundException('Active customer not found');
    const startsAt = new Date(dto.startsAt);
    const endsAt = await this.availability.assertBookable(
      dto.employeeId,
      dto.serviceId,
      startsAt,
    );
    try {
      return await this.prisma.$transaction(async (tx) =>
        tx.appointment.create({
          data: {
            customerId,
            employeeId: dto.employeeId,
            serviceId: dto.serviceId,
            startsAt,
            endsAt,
            customerNote: dto.customerNote,
            adminNote:
              actor.role === UserRole.CUSTOMER ? undefined : dto.adminNote,
          },
          include,
        }),
      );
    } catch (error) {
      if (this.isConflict(error))
        throw new ConflictException('The selected slot is no longer available');
      throw error;
    }
  }
  async list(query: AppointmentQueryDto, actor: Actor) {
    const where: Prisma.AppointmentWhereInput = {
      ...(query.status && { status: query.status }),
      ...(query.serviceId && { serviceId: query.serviceId }),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from && { gte: new Date(query.from) }),
              ...(query.to && { lt: new Date(query.to) }),
            },
          }
        : {}),
    };
    if (actor.role === UserRole.CUSTOMER) where.customerId = actor.id;
    else if (actor.role === UserRole.EMPLOYEE) where.employeeId = actor.id;
    else {
      if (query.customerId) where.customerId = query.customerId;
      if (query.employeeId) where.employeeId = query.employeeId;
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where,
        include,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.appointment.count({ where }),
    ]);
    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        pages: Math.ceil(total / query.limit),
      },
    };
  }
  async detail(id: string, actor: Actor) {
    const item = await this.prisma.appointment.findUnique({
      where: { id },
      include,
    });
    if (!item) throw new NotFoundException('Appointment not found');
    this.authorize(item, actor);
    return item;
  }
  async update(id: string, dto: UpdateAppointmentDto, actor: Actor) {
    const old = await this.detail(id, actor);
    if (actor.role === UserRole.CUSTOMER)
      throw new ForbiddenException(
        'Customers must use the cancellation endpoint',
      );
    if (
      old.status === AppointmentStatus.COMPLETED &&
      (dto.status !== AppointmentStatus.COMPLETED ||
        dto.employeeId !== undefined ||
        dto.startsAt !== undefined ||
        dto.adminNote !== undefined)
    )
      throw new BadRequestException('Completed appointments cannot be edited');
    if (dto.status === AppointmentStatus.CANCELLED)
      throw new BadRequestException('Use the cancellation endpoint');
    if (dto.status) this.transition(old.status, dto.status);
    if (dto.status === AppointmentStatus.COMPLETED) {
      return this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;
        const current = await tx.appointment.findUniqueOrThrow({
          where: { id },
        });
        if (current.status === AppointmentStatus.COMPLETED)
          return tx.appointment.findUniqueOrThrow({ where: { id }, include });
        this.transition(current.status, AppointmentStatus.COMPLETED);
        await this.inventory.completeAppointment(tx, id, actor.id);
        return tx.appointment.update({
          where: { id },
          data: {
            status: AppointmentStatus.COMPLETED,
            adminNote: dto.adminNote,
          },
          include,
        });
      });
    }
    const employeeId = dto.employeeId ?? old.employeeId;
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : old.startsAt;
    let endsAt = old.endsAt;
    if (dto.employeeId || dto.startsAt) {
      if (actor.role !== UserRole.ADMIN && actor.role !== UserRole.SUPER_ADMIN)
        throw new ForbiddenException('Only admins may reschedule');
      endsAt = await this.availability.assertBookable(
        employeeId,
        old.serviceId,
        startsAt,
      );
    }
    try {
      return await this.prisma.appointment.update({
        where: { id },
        data: {
          status: dto.status,
          employeeId,
          startsAt,
          endsAt,
          adminNote: dto.adminNote,
        },
        include,
      });
    } catch (error) {
      if (this.isConflict(error))
        throw new ConflictException('The selected slot is no longer available');
      throw error;
    }
  }
  async cancel(id: string, dto: CancelAppointmentDto, actor: Actor) {
    const old = await this.detail(id, actor);
    if (this.isFinal(old.status))
      throw new BadRequestException('Appointment cannot be cancelled');
    if (actor.role === UserRole.CUSTOMER && old.startsAt <= new Date())
      throw new BadRequestException('Past appointments cannot be cancelled');
    return this.prisma.appointment.update({
      where: { id },
      data: {
        status: AppointmentStatus.CANCELLED,
        cancellationReason: dto.reason,
        cancelledAt: new Date(),
        cancelledById: actor.id,
      },
      include,
    });
  }
  private authorize(
    item: { customerId: string; employeeId: string },
    actor: Actor,
  ) {
    if (actor.role === UserRole.CUSTOMER && item.customerId !== actor.id)
      throw new ForbiddenException();
    if (actor.role === UserRole.EMPLOYEE && item.employeeId !== actor.id)
      throw new ForbiddenException();
  }
  private transition(from: AppointmentStatus, to: AppointmentStatus) {
    const employee: Record<AppointmentStatus, AppointmentStatus[]> = {
      PENDING: [AppointmentStatus.CONFIRMED, AppointmentStatus.CANCELLED],
      CONFIRMED: [
        AppointmentStatus.COMPLETED,
        AppointmentStatus.NO_SHOW,
        AppointmentStatus.CANCELLED,
      ],
      COMPLETED: [],
      CANCELLED: [],
      NO_SHOW: [],
    };
    if (from === to) return;
    if (!employee[from].includes(to))
      throw new BadRequestException('Invalid appointment status transition');
    if (this.isFinal(from))
      throw new BadRequestException(
        'Final appointment status cannot be changed',
      );
  }
  private isConflict(error: unknown) {
    const text =
      error instanceof Error ? `${error.name} ${error.message}` : String(error);
    return (
      text.includes('appointments_employee_no_overlap') ||
      text.includes('23P01')
    );
  }
  private isFinal(status: AppointmentStatus) {
    return (
      status === AppointmentStatus.COMPLETED ||
      status === AppointmentStatus.CANCELLED ||
      status === AppointmentStatus.NO_SHOW
    );
  }
}
