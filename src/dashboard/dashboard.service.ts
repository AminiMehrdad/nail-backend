import { Injectable } from '@nestjs/common';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
type Actor = { id: string; role: UserRole };
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}
  async summary(actor: Actor) {
    const now = new Date();
    const day = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const tomorrow = new Date(day.getTime() + 86400000);
    const active = [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED];
    if (actor.role === UserRole.CUSTOMER) {
      const where = { customerId: actor.id };
      const [next, upcomingCount, completedCount, recentAppointments] =
        await Promise.all([
          this.prisma.appointment.findFirst({
            where: { ...where, status: { in: active }, startsAt: { gte: now } },
            include: {
              service: true,
              employee: { select: { id: true, name: true } },
            },
            orderBy: { startsAt: 'asc' },
          }),
          this.prisma.appointment.count({
            where: { ...where, status: { in: active }, startsAt: { gte: now } },
          }),
          this.prisma.appointment.count({
            where: { ...where, status: AppointmentStatus.COMPLETED },
          }),
          this.prisma.appointment.findMany({
            where,
            include: {
              service: true,
              employee: { select: { id: true, name: true } },
            },
            take: 5,
            orderBy: { startsAt: 'desc' },
          }),
        ]);
      return {
        nextAppointment: next,
        upcomingCount,
        completedCount,
        recentAppointments,
      };
    }
    if (actor.role === UserRole.EMPLOYEE) {
      const where = { employeeId: actor.id };
      const [todaySchedule, nextAppointment, completedCount, pendingCount] =
        await Promise.all([
          this.prisma.appointment.findMany({
            where: { ...where, startsAt: { gte: day, lt: tomorrow } },
            include: {
              service: true,
              customer: { select: { id: true, name: true } },
            },
            orderBy: { startsAt: 'asc' },
          }),
          this.prisma.appointment.findFirst({
            where: { ...where, status: { in: active }, startsAt: { gte: now } },
            include: {
              service: true,
              customer: { select: { id: true, name: true } },
            },
            orderBy: { startsAt: 'asc' },
          }),
          this.prisma.appointment.count({
            where: { ...where, status: AppointmentStatus.COMPLETED },
          }),
          this.prisma.appointment.count({
            where: { ...where, status: AppointmentStatus.PENDING },
          }),
        ]);
      return { todaySchedule, nextAppointment, completedCount, pendingCount };
    }
    const [
      todayBookings,
      activeCustomers,
      activeEmployees,
      statusRows,
      recentAppointments,
    ] = await Promise.all([
      this.prisma.appointment.count({
        where: { startsAt: { gte: day, lt: tomorrow } },
      }),
      this.prisma.user.count({
        where: { role: UserRole.CUSTOMER, isActive: true },
      }),
      this.prisma.user.count({
        where: { role: UserRole.EMPLOYEE, isActive: true },
      }),
      this.prisma.appointment.groupBy({ by: ['status'], _count: true }),
      this.prisma.appointment.findMany({
        include: {
          service: true,
          customer: { select: { id: true, name: true } },
          employee: { select: { id: true, name: true } },
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const completed = await this.prisma.appointment.findMany({
      where: { status: AppointmentStatus.COMPLETED },
      select: { service: { select: { priceMinor: true } } },
    });
    return {
      todayBookings,
      revenueMinor: completed.reduce((sum, x) => sum + x.service.priceMinor, 0),
      activeCustomers,
      activeEmployees,
      statusCounts: Object.fromEntries(
        statusRows.map((x) => [x.status, x._count]),
      ),
      recentAppointments,
    };
  }
}
