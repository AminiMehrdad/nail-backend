import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateAvailabilityDto,
  CreateBlockDto,
  SlotQueryDto,
  UpdateAvailabilityDto,
} from './dto/availability.dto';

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}
  list(employeeId?: string) {
    return this.prisma.weeklyAvailability.findMany({
      where: employeeId ? { employeeId } : {},
      orderBy: [
        { employeeId: 'asc' },
        { weekday: 'asc' },
        { startMinute: 'asc' },
      ],
    });
  }
  async create(dto: CreateAvailabilityDto) {
    this.validateMinutes(dto.startMinute, dto.endMinute);
    await this.employee(dto.employeeId);
    return this.prisma.weeklyAvailability.create({ data: dto });
  }
  async update(id: string, dto: UpdateAvailabilityDto) {
    const old = await this.prisma.weeklyAvailability.findUnique({
      where: { id },
    });
    if (!old) throw new NotFoundException('Availability not found');
    this.validateMinutes(
      dto.startMinute ?? old.startMinute,
      dto.endMinute ?? old.endMinute,
    );
    return this.prisma.weeklyAvailability.update({ where: { id }, data: dto });
  }
  async remove(id: string) {
    await this.prisma.weeklyAvailability.delete({ where: { id } });
  }
  blocks(employeeId?: string) {
    return this.prisma.blockedTime.findMany({
      where: employeeId ? { employeeId } : {},
      orderBy: { startsAt: 'asc' },
    });
  }
  async createBlock(dto: CreateBlockDto) {
    const startsAt = new Date(dto.startsAt),
      endsAt = new Date(dto.endsAt);
    if (startsAt >= endsAt)
      throw new BadRequestException('Block end must be after start');
    await this.employee(dto.employeeId);
    return this.prisma.blockedTime.create({
      data: {
        employeeId: dto.employeeId,
        startsAt,
        endsAt,
        reason: dto.reason,
      },
    });
  }
  async removeBlock(id: string) {
    await this.prisma.blockedTime.delete({ where: { id } });
  }
  async slots(query: SlotQueryDto) {
    const service = await this.prisma.service.findFirst({
      where: { id: query.serviceId, isActive: true },
    });
    if (!service) throw new NotFoundException('Active service not found');
    const from = new Date(query.from),
      to = query.to ? new Date(query.to) : new Date(from.getTime() + 86400000);
    const now = new Date();
    const horizon = this.config.get<number>('booking.horizonDays') ?? 90;
    if (
      from >= to ||
      to.getTime() - from.getTime() > horizon * 86400000 ||
      to > new Date(now.getTime() + horizon * 86400000)
    )
      throw new BadRequestException('Invalid slot range');
    const employees = await this.prisma.user.findMany({
      where: {
        role: UserRole.EMPLOYEE,
        isActive: true,
        ...(query.employeeId && { id: query.employeeId }),
        employeeServices: { some: { serviceId: service.id } },
      },
      select: { id: true, name: true },
    });
    if (query.employeeId && !employees.length)
      throw new NotFoundException('Eligible employee not found');
    const ids = employees.map((e) => e.id);
    const [periods, blocks, appointments] = await Promise.all([
      this.prisma.weeklyAvailability.findMany({
        where: { employeeId: { in: ids }, isActive: true },
      }),
      this.prisma.blockedTime.findMany({
        where: {
          employeeId: { in: ids },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
      }),
      this.prisma.appointment.findMany({
        where: {
          employeeId: { in: ids },
          startsAt: { lt: to },
          endsAt: { gt: from },
          status: {
            in: [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED],
          },
        },
      }),
    ]);
    const interval = this.config.get<number>('booking.intervalMinutes') ?? 15;
    const result: {
      employeeId: string;
      employeeName: string | null;
      startsAt: string;
      endsAt: string;
    }[] = [];
    for (const employee of employees)
      for (const period of periods.filter(
        (p) => p.employeeId === employee.id,
      )) {
        for (
          let day = this.utcDay(from);
          day < to;
          day = new Date(day.getTime() + 86400000)
        ) {
          if (day.getUTCDay() !== period.weekday) continue;
          const open = new Date(day.getTime() + period.startMinute * 60000),
            close = new Date(day.getTime() + period.endMinute * 60000);
          for (
            let start = open;
            start.getTime() + service.durationMinutes * 60000 <=
            close.getTime();
            start = new Date(start.getTime() + interval * 60000)
          ) {
            const end = new Date(
              start.getTime() + service.durationMinutes * 60000,
            );
            if (start < from || start < now || end > to) continue;
            const overlaps = [...blocks, ...appointments].some(
              (x) =>
                x.employeeId === employee.id &&
                x.startsAt < end &&
                x.endsAt > start,
            );
            if (!overlaps)
              result.push({
                employeeId: employee.id,
                employeeName: employee.name,
                startsAt: start.toISOString(),
                endsAt: end.toISOString(),
              });
          }
        }
      }
    return result.sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.employeeId.localeCompare(b.employeeId),
    );
  }
  async assertBookable(employeeId: string, serviceId: string, startsAt: Date) {
    const slots = await this.slots({
      employeeId,
      serviceId,
      from: startsAt.toISOString(),
      to: new Date(startsAt.getTime() + 86400000).toISOString(),
    });
    const slot = slots.find((x) => x.startsAt === startsAt.toISOString());
    if (!slot) throw new BadRequestException('Selected slot is not bookable');
    return new Date(slot.endsAt);
  }
  private utcDay(date: Date) {
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
  }
  private validateMinutes(start: number, end: number) {
    if (start >= end)
      throw new BadRequestException('Availability end must be after start');
  }
  private async employee(id: string) {
    const e = await this.prisma.user.findFirst({
      where: { id, role: UserRole.EMPLOYEE, isActive: true },
    });
    if (!e) throw new NotFoundException('Active employee not found');
    return e;
  }
}
