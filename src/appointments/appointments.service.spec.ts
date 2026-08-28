import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AppointmentStatus, UserRole } from '@prisma/client';
import { AvailabilityService } from '../availability/availability.service';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { AppointmentsService } from './appointments.service';

describe('AppointmentsService authorization and transitions', () => {
  const base = {
    id: 'a1',
    customerId: 'c1',
    employeeId: 'e1',
    serviceId: 's1',
    startsAt: new Date(Date.now() + 3600000),
    endsAt: new Date(Date.now() + 7200000),
    status: AppointmentStatus.PENDING,
  };
  const prisma = { appointment: { findUnique: jest.fn(), update: jest.fn() } };
  const service = new AppointmentsService(
    prisma as unknown as PrismaService,
    {} as AvailabilityService,
    {} as InventoryService,
  );

  beforeEach(() => jest.clearAllMocks());
  it('does not expose another customer appointment', async () => {
    prisma.appointment.findUnique.mockResolvedValue(base);
    await expect(
      service.detail('a1', { id: 'other', role: UserRole.CUSTOMER }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('allows an assigned employee to confirm a pending appointment', async () => {
    jest.spyOn(service, 'detail').mockResolvedValue(base as never);
    prisma.appointment.update.mockResolvedValue({
      ...base,
      status: AppointmentStatus.CONFIRMED,
    });
    await expect(
      service.update(
        'a1',
        { status: AppointmentStatus.CONFIRMED },
        { id: 'e1', role: UserRole.EMPLOYEE },
      ),
    ).resolves.toMatchObject({ status: AppointmentStatus.CONFIRMED });
  });
  it('rejects an employee skipping directly from pending to completed', async () => {
    jest.spyOn(service, 'detail').mockResolvedValue(base as never);
    await expect(
      service.update(
        'a1',
        { status: AppointmentStatus.COMPLETED },
        { id: 'e1', role: UserRole.EMPLOYEE },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each([
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ])('does not reopen final status %s', async (status) => {
    jest
      .spyOn(service, 'detail')
      .mockResolvedValue({ ...base, status } as never);
    await expect(
      service.update(
        'a1',
        { status: AppointmentStatus.CONFIRMED },
        { id: 'admin', role: UserRole.ADMIN },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
