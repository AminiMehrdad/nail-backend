import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '../auth/auth.constants';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssignServicesDto,
  CreateServiceDto,
  ServiceQueryDto,
  UpdateServiceDto,
} from './dto/service.dto';

@Injectable()
export class ServicesService {
  constructor(private readonly prisma: PrismaService) {}
  active() {
    return this.prisma.service.findMany({
      where: { isActive: true },
      orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
    });
  }
  async list(query: ServiceQueryDto) {
    const where =
      query.isActive === undefined ? {} : { isActive: query.isActive };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.service.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.service.count({ where }),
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
  create(dto: CreateServiceDto) {
    return this.prisma.service.create({ data: dto });
  }
  async update(id: string, dto: UpdateServiceDto) {
    await this.require(id);
    return this.prisma.service.update({ where: { id }, data: dto });
  }
  async require(id: string, activeOnly = false) {
    const service = await this.prisma.service.findFirst({
      where: { id, ...(activeOnly && { isActive: true }) },
    });
    if (!service) throw new NotFoundException('Service not found');
    return service;
  }
  async getAssignments(employeeId: string) {
    await this.requireEmployee(employeeId);
    return this.prisma.employeeService.findMany({
      where: { employeeId },
      include: { service: true },
      orderBy: { service: { nameEn: 'asc' } },
    });
  }
  async assign(employeeId: string, dto: AssignServicesDto) {
    await this.requireEmployee(employeeId);
    const ids = [...new Set(dto.serviceIds)];
    const count = await this.prisma.service.count({
      where: { id: { in: ids } },
    });
    if (count !== ids.length)
      throw new BadRequestException('One or more services do not exist');
    await this.prisma.$transaction(async (tx) => {
      await tx.employeeService.deleteMany({ where: { employeeId } });
      if (ids.length)
        await tx.employeeService.createMany({
          data: ids.map((serviceId) => ({ employeeId, serviceId })),
        });
    });
    return this.getAssignments(employeeId);
  }
  private async requireEmployee(id: string) {
    const employee = await this.prisma.user.findFirst({
      where: { id, role: UserRole.EMPLOYEE, isActive: true },
    });
    if (!employee) throw new NotFoundException('Active employee not found');
    return employee;
  }
}
