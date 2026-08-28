import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AppointmentStatus,
  InventoryMovementType,
  MeasurementUnit,
  PrismaClient,
  UserRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Development seed is disabled in production');
  const passwordHash = await bcrypt.hash(
    process.env.SEED_PASSWORD ?? 'ChangeMe123!',
    12,
  );
  const users = await Promise.all(
    Object.values(UserRole).map((role, i) =>
      prisma.user.upsert({
        where: { phoneNumber: `+98912000000${i}` },
        update: { role, isActive: true },
        create: {
          phoneNumber: `+98912000000${i}`,
          name: role.replace('_', ' '),
          role,
          authCredential: { create: { passwordHash } },
        },
      }),
    ),
  );
  const employee = users.find((u) => u.role === UserRole.EMPLOYEE)!;
  const customer = users.find((u) => u.role === UserRole.CUSTOMER)!;
  const service = await prisma.service.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      nameEn: 'Classic Manicure',
      nameFa: 'مانیکور کلاسیک',
      durationMinutes: 60,
      priceMinor: 1500000,
    },
  });
  await prisma.employeeService.upsert({
    where: {
      employeeId_serviceId: { employeeId: employee.id, serviceId: service.id },
    },
    update: {},
    create: { employeeId: employee.id, serviceId: service.id },
  });
  for (const weekday of [0, 1, 2, 3, 4, 5, 6])
    await prisma.weeklyAvailability.upsert({
      where: { id: `10000000-0000-4000-8000-00000000000${weekday}` },
      update: {},
      create: {
        id: `10000000-0000-4000-8000-00000000000${weekday}`,
        employeeId: employee.id,
        weekday,
        startMinute: 540,
        endMinute: 1020,
      },
    });
  const startsAt = new Date(Date.now() + 7 * 86400000);
  startsAt.setUTCHours(9, 0, 0, 0);
  await prisma.appointment.upsert({
    where: { id: '20000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '20000000-0000-4000-8000-000000000001',
      customerId: customer.id,
      employeeId: employee.id,
      serviceId: service.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3600000),
      status: AppointmentStatus.CONFIRMED,
    },
  });
  await prisma.$transaction(async (tx) => {
    const material = await tx.material.upsert({
      where: { sku: 'GEL-POLISH-DEMO' },
      update: {},
      create: {
        id: '30000000-0000-4000-8000-000000000001',
        sku: 'GEL-POLISH-DEMO',
        nameEn: 'Gel Polish',
        nameFa: 'لاک ژل',
        category: 'Polish',
        unit: MeasurementUnit.MILLILITER,
        currentStock: 0,
        minimumStock: 20,
        targetStock: 150,
        weightedAverageCost: 0,
      },
    });
    if (
      !(await tx.inventoryMovement.findUnique({
        where: { id: '31000000-0000-4000-8000-000000000001' },
      }))
    ) {
      await tx.material.update({
        where: { id: material.id },
        data: { currentStock: 100, weightedAverageCost: 5000 },
      });
      await tx.inventoryMovement.create({
        data: {
          id: '31000000-0000-4000-8000-000000000001',
          materialId: material.id,
          type: InventoryMovementType.OPENING_BALANCE,
          quantityDelta: 100,
          unitCostMinor: 5000,
          totalCostMinor: 500000,
          resultingStock: 100,
          reason: 'Development seed opening balance',
          performedById: users.find((u) => u.role === UserRole.SUPER_ADMIN)!.id,
        },
      });
    }
    if (
      !(await tx.inventoryMovement.findUnique({
        where: { id: '31000000-0000-4000-8000-000000000002' },
      }))
    ) {
      await tx.material.update({
        where: { id: material.id },
        data: { currentStock: 125, weightedAverageCost: 5200 },
      });
      await tx.inventoryMovement.create({
        data: {
          id: '31000000-0000-4000-8000-000000000002',
          materialId: material.id,
          type: InventoryMovementType.PURCHASE,
          quantityDelta: 25,
          unitCostMinor: 6000,
          totalCostMinor: 150000,
          resultingStock: 125,
          supplierName: 'Development Supplier',
          referenceNumber: 'DEV-INV-001',
          reason: 'Development seed purchase',
          performedById: users.find((u) => u.role === UserRole.SUPER_ADMIN)!.id,
        },
      });
    }
    await tx.serviceMaterial.upsert({
      where: {
        serviceId_materialId: {
          serviceId: service.id,
          materialId: material.id,
        },
      },
      update: {},
      create: {
        serviceId: service.id,
        materialId: material.id,
        expectedQuantity: 2,
        wastePercent: 0,
      },
    });
    const usageAppointment = await tx.appointment.upsert({
      where: { id: '20000000-0000-4000-8000-000000000002' },
      update: {},
      create: {
        id: '20000000-0000-4000-8000-000000000002',
        customerId: customer.id,
        employeeId: employee.id,
        serviceId: service.id,
        startsAt: new Date(Date.now() - 8 * 86400000),
        endsAt: new Date(Date.now() - 8 * 86400000 + 3600000),
        status: AppointmentStatus.COMPLETED,
      },
    });
    if (
      !(await tx.appointmentMaterialUsage.findUnique({
        where: {
          appointmentId_materialId: {
            appointmentId: usageAppointment.id,
            materialId: material.id,
          },
        },
      }))
    ) {
      const current = await tx.material.findUniqueOrThrow({
        where: { id: material.id },
      });
      const resulting = current.currentStock.sub(2);
      await tx.material.update({
        where: { id: material.id },
        data: { currentStock: resulting },
      });
      await tx.inventoryMovement.create({
        data: {
          id: '31000000-0000-4000-8000-000000000003',
          materialId: material.id,
          appointmentId: usageAppointment.id,
          type: InventoryMovementType.APPOINTMENT_USAGE,
          quantityDelta: -2,
          unitCostMinor: current.weightedAverageCost,
          totalCostMinor: current.weightedAverageCost * 2,
          resultingStock: resulting,
          reason: 'Development seed appointment usage',
          performedById: employee.id,
        },
      });
      await tx.appointmentMaterialUsage.create({
        data: {
          appointmentId: usageAppointment.id,
          materialId: material.id,
          expectedQuantity: 2,
          actualQuantity: 2,
          appliedUnitCostMinor: current.weightedAverageCost,
          totalUsageCostMinor: current.weightedAverageCost * 2,
          recordedById: employee.id,
        },
      });
    }
  });
}
void main().finally(() => prisma.$disconnect());
