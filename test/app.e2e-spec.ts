import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Maia Nail API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });
  it('allows only one of two concurrent requests to book the same slot', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        phoneNumber: '+989120000003',
        password: process.env.SEED_PASSWORD ?? 'ChangeMe123!',
      })
      .expect(201);
    const loginBody: unknown = login.body;
    if (!isRecord(loginBody) || typeof loginBody.accessToken !== 'string')
      throw new Error('Login response did not contain an access token');
    const service = await prisma.service.findFirstOrThrow({
      where: { isActive: true },
      include: { employees: true },
    });
    const from = new Date(Date.now() + 86400000);
    const to = new Date(from.getTime() + 10 * 86400000);
    const slots = await request(app.getHttpServer())
      .get('/availability/slots')
      .query({
        serviceId: service.id,
        employeeId: service.employees[0].employeeId,
        from: from.toISOString(),
        to: to.toISOString(),
      })
      .expect(200);
    const slotsBody: unknown = slots.body;
    if (!Array.isArray(slotsBody) || !isSlot(slotsBody[0]))
      throw new Error('No valid slot returned');
    expect(slotsBody.length).toBeGreaterThan(0);
    const slot = slotsBody[0];
    const payload = {
      serviceId: service.id,
      employeeId: slot.employeeId,
      startsAt: slot.startsAt,
    };
    const responses = await Promise.all([
      request(app.getHttpServer())
        .post('/appointments')
        .set('Authorization', `Bearer ${loginBody.accessToken}`)
        .send(payload),
      request(app.getHttpServer())
        .post('/appointments')
        .set('Authorization', `Bearer ${loginBody.accessToken}`)
        .send(payload),
    ]);
    expect(responses.map((x) => x.status).sort()).toEqual([201, 409]);
    await prisma.appointment.deleteMany({
      where: { startsAt: new Date(slot.startsAt), employeeId: slot.employeeId },
    });
  });
  it('reports process liveness without backing services', async () => {
    await request(app.getHttpServer())
      .get('/health/live')
      .expect(200)
      .expect((response) => {
        const body: unknown = response.body;
        if (!isRecord(body)) throw new Error('Invalid health response');
        expect(body.status).toBe('ok');
        if (typeof body.timestamp !== 'string')
          throw new Error('Invalid timestamp');
        expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
      });
  });
  it('maintains a locked inventory ledger through purchase, completion, actual usage, reversal, and count', async () => {
    const adminToken = await login('+989120000001');
    const customerToken = await login('+989120000003');
    await request(app.getHttpServer())
      .get('/admin/materials')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
    const sku = `E2E-${Date.now()}`;
    const created = await request(app.getHttpServer())
      .post('/admin/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nameEn: 'E2E Gel',
        nameFa: 'ژل تست',
        sku,
        category: 'Test',
        unit: 'MILLILITER',
        openingStock: '10',
        minimumStock: '5',
        openingUnitCostMinor: 100,
      })
      .expect(201);
    const material = record(created.body);
    const materialId = textField(material, 'id');
    const purchase = {
      quantity: '10',
      unitCostMinor: 200,
      supplierName: 'E2E Supplier',
      referenceNumber: `INV-${Date.now()}`,
      purchaseDate: new Date().toISOString(),
    };
    const purchaseResponses = await Promise.all([
      request(app.getHttpServer())
        .post(`/admin/materials/${materialId}/purchases`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(purchase),
      request(app.getHttpServer())
        .post(`/admin/materials/${materialId}/purchases`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...purchase,
          referenceNumber: `${purchase.referenceNumber}-2`,
        }),
    ]);
    expect(purchaseResponses.map((x) => x.status)).toEqual([201, 201]);
    let stored = await prisma.material.findUniqueOrThrow({
      where: { id: materialId },
    });
    expect(stored.currentStock.toString()).toBe('30');
    expect(stored.weightedAverageCost).toBe(167);
    const service = await prisma.service.findFirstOrThrow({
      where: { isActive: true },
      include: { materials: true, employees: true },
    });
    const originalRecipe = service.materials;
    await request(app.getHttpServer())
      .put(`/admin/services/${service.id}/materials`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ materialId, expectedQuantity: '2', wastePercent: '0' }],
      })
      .expect(200);
    const waste = await request(app.getHttpServer())
      .post(`/admin/materials/${materialId}/adjustments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'WASTE',
        quantity: '29',
        reason: 'E2E insufficient stock setup',
      })
      .expect(201);
    const wasteMovementId = textField(record(waste.body).movement, 'id');
    const from = new Date(Date.now() + 86400000),
      to = new Date(from.getTime() + 10 * 86400000);
    const slotsResponse = await request(app.getHttpServer())
      .get('/availability/slots')
      .query({
        serviceId: service.id,
        employeeId: service.employees[0].employeeId,
        from: from.toISOString(),
        to: to.toISOString(),
      })
      .expect(200);
    const slotsBody: unknown = slotsResponse.body;
    if (!Array.isArray(slotsBody) || !isSlot(slotsBody[0]))
      throw new Error('No slot for inventory test');
    const slot = slotsBody[0];
    const booked = await request(app.getHttpServer())
      .post('/appointments')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        serviceId: service.id,
        employeeId: slot.employeeId,
        startsAt: slot.startsAt,
      })
      .expect(201);
    const appointmentId = textField(record(booked.body), 'id');
    await request(app.getHttpServer())
      .patch(`/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CONFIRMED' })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/appointments/${appointmentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'COMPLETED' })
      .expect(409);
    await request(app.getHttpServer())
      .post(`/admin/inventory/movements/${wasteMovementId}/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Restore after insufficient-stock test' })
      .expect(201);
    const completions = await Promise.all([
      request(app.getHttpServer())
        .patch(`/appointments/${appointmentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'COMPLETED' }),
      request(app.getHttpServer())
        .patch(`/appointments/${appointmentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'COMPLETED' }),
    ]);
    expect(completions.map((x) => x.status)).toEqual([200, 200]);
    expect(
      await prisma.appointmentMaterialUsage.count({
        where: { appointmentId, materialId },
      }),
    ).toBe(1);
    stored = await prisma.material.findUniqueOrThrow({
      where: { id: materialId },
    });
    expect(stored.currentStock.toString()).toBe('28');
    await request(app.getHttpServer())
      .put(`/appointments/${appointmentId}/material-usage`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ materialId, actualQuantity: '3', note: 'E2E actual' }],
      })
      .expect(200);
    expect(
      (
        await prisma.material.findUniqueOrThrow({ where: { id: materialId } })
      ).currentStock.toString(),
    ).toBe('27');
    await request(app.getHttpServer())
      .post(`/appointments/${appointmentId}/material-usage/reverse`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'E2E explicit reversal' })
      .expect(201);
    expect(
      (
        await prisma.material.findUniqueOrThrow({ where: { id: materialId } })
      ).currentStock.toString(),
    ).toBe('30');
    const countResponse = await request(app.getHttpServer())
      .post('/admin/inventory/counts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'E2E count' })
      .expect(201);
    const countBody = record(countResponse.body);
    const countId = textField(countBody, 'id');
    const countItems = arrayField(countBody, 'items').map((value) => {
      const item = record(value);
      const id = textField(item, 'materialId');
      return {
        materialId: id,
        countedQuantity:
          id === materialId ? '29' : textField(item, 'expectedQuantity'),
        note: 'E2E counted',
      };
    });
    await request(app.getHttpServer())
      .patch(`/admin/inventory/counts/${countId}/items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: countItems })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/admin/inventory/counts/${countId}/finalize`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/admin/inventory/counts/${countId}/items`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ items: countItems })
      .expect(409);
    await request(app.getHttpServer())
      .patch(`/admin/materials/${materialId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ minimumStock: '30' })
      .expect(200);
    const low = await request(app.getHttpServer())
      .get('/admin/materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .query({ lowStock: true })
      .expect(200);
    expect(JSON.stringify(low.body)).toContain(sku);
    const rangeQuery = {
      from: new Date(Date.now() - 86400000).toISOString(),
      to: new Date(Date.now() + 86400000).toISOString(),
    };
    await request(app.getHttpServer())
      .get('/admin/inventory/summary')
      .set('Authorization', `Bearer ${adminToken}`)
      .query(rangeQuery)
      .expect(200);
    await request(app.getHttpServer())
      .get('/admin/inventory/reports/usage')
      .set('Authorization', `Bearer ${adminToken}`)
      .query({ ...rangeQuery, groupBy: 'appointment' })
      .expect(200);
    await prisma.serviceMaterial.deleteMany({
      where: { serviceId: service.id },
    });
    if (originalRecipe.length)
      await prisma.serviceMaterial.createMany({
        data: originalRecipe.map((x) => ({
          serviceId: x.serviceId,
          materialId: x.materialId,
          expectedQuantity: x.expectedQuantity,
          wastePercent: x.wastePercent,
        })),
      });
  });
  it('reports readiness when PostgreSQL and Redis are available', async () => {
    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect((response) => {
        const body: unknown = response.body;
        if (!isRecord(body)) throw new Error('Invalid readiness response');
        expect(body.checks).toEqual({ postgres: true, redis: true });
      });
  });
  afterAll(async () => {
    await app.close();
  });
  async function login(phoneNumber: string) {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        phoneNumber,
        password: process.env.SEED_PASSWORD ?? 'ChangeMe123!',
      })
      .expect(201);
    return textField(record(response.body), 'accessToken');
  }
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
function isSlot(
  value: unknown,
): value is { employeeId: string; startsAt: string } {
  return (
    isRecord(value) &&
    typeof value.employeeId === 'string' &&
    typeof value.startsAt === 'string'
  );
}
function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Expected object response');
  return value;
}
function textField(value: unknown, field: string): string {
  const object = record(value);
  const result = object[field];
  if (typeof result !== 'string')
    throw new Error(`Expected string field ${field}`);
  return result;
}
function arrayField(value: unknown, field: string): unknown[] {
  const object = record(value);
  const result = object[field];
  if (!Array.isArray(result)) throw new Error(`Expected array field ${field}`);
  return result;
}
