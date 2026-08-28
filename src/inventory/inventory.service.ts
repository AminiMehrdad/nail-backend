import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AppointmentStatus,
  InventoryCountStatus,
  InventoryMovementType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdjustmentDto,
  CreateCountDto,
  CreateMaterialDto,
  DateRangeQueryDto,
  MaterialQueryDto,
  MovementQueryDto,
  PurchaseDto,
  RecordActualUsageDto,
  ReplaceRecipeDto,
  ReverseUsageDto,
  UpdateCountItemsDto,
  UpdateMaterialDto,
  UsageReportQueryDto,
} from './dto/inventory.dto';
import {
  quantityCostMinor,
  quantityWithWaste,
  weightedAverageCost,
} from './inventory-cost';
type Actor = { id: string; role: UserRole };
type Tx = Prisma.TransactionClient;
const materialInclude = {
  serviceRecipes: { include: { service: true } },
} as const;
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}
  async createMaterial(dto: CreateMaterialDto, actor: Actor) {
    const opening = this.decimal(dto.openingStock);
    if (opening.isNegative())
      throw new BadRequestException('Opening stock cannot be negative');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const material = await tx.material.create({
          data: {
            nameEn: dto.nameEn,
            nameFa: dto.nameFa,
            descriptionEn: dto.descriptionEn,
            descriptionFa: dto.descriptionFa,
            sku: dto.sku.trim(),
            category: dto.category,
            unit: dto.unit,
            currentStock: opening,
            minimumStock: this.nonnegative(dto.minimumStock, 'minimumStock'),
            targetStock:
              dto.targetStock === undefined
                ? undefined
                : this.nonnegative(dto.targetStock, 'targetStock'),
            weightedAverageCost: opening.isZero()
              ? 0
              : dto.openingUnitCostMinor,
          },
        });
        if (!opening.isZero())
          await tx.inventoryMovement.create({
            data: {
              materialId: material.id,
              type: InventoryMovementType.OPENING_BALANCE,
              quantityDelta: opening,
              unitCostMinor: dto.openingUnitCostMinor,
              totalCostMinor: this.money(opening, dto.openingUnitCostMinor),
              resultingStock: opening,
              reason: 'Opening balance',
              performedById: actor.id,
            },
          });
        return material;
      });
    } catch (error) {
      if (this.unique(error))
        throw new ConflictException('Material SKU already exists');
      throw error;
    }
  }
  async listMaterials(query: MaterialQueryDto) {
    const ids =
      query.lowStock || query.outOfStock
        ? await this.prisma.$queryRaw<
            { id: string }[]
          >`SELECT id FROM materials WHERE ${query.outOfStock ? Prisma.sql`"currentStock" <= 0` : Prisma.sql`"currentStock" <= "minimumStock"`}`
        : undefined;
    const where: Prisma.MaterialWhereInput = {
      ...(query.active !== undefined && { isActive: query.active }),
      ...(query.category && { category: query.category }),
      ...(query.unit && { unit: query.unit }),
      ...(query.search && {
        OR: [
          { nameEn: { contains: query.search, mode: 'insensitive' } },
          { nameFa: { contains: query.search, mode: 'insensitive' } },
          { sku: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
      ...(ids && { id: { in: ids.map((x) => x.id) } }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.material.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ nameEn: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.material.count({ where }),
    ]);
    return this.page(items, total, query);
  }
  async material(id: string) {
    const item = await this.prisma.material.findUnique({
      where: { id },
      include: materialInclude,
    });
    if (!item) throw new NotFoundException('Material not found');
    return item;
  }
  async updateMaterial(id: string, dto: UpdateMaterialDto) {
    await this.material(id);
    return this.prisma.material.update({
      where: { id },
      data: {
        ...dto,
        minimumStock:
          dto.minimumStock === undefined
            ? undefined
            : this.nonnegative(dto.minimumStock, 'minimumStock'),
        targetStock:
          dto.targetStock === undefined
            ? undefined
            : this.nonnegative(dto.targetStock, 'targetStock'),
      },
    });
  }
  async purchase(id: string, dto: PurchaseDto, actor: Actor) {
    const quantity = this.positive(dto.quantity);
    return this.prisma.$transaction(async (tx) => {
      const material = await this.lock(tx, id);
      const average = weightedAverageCost(
        material.currentStock,
        material.weightedAverageCost,
        quantity,
        dto.unitCostMinor,
      );
      const movement = await this.apply(
        tx,
        material,
        quantity,
        InventoryMovementType.PURCHASE,
        actor.id,
        {
          unitCostMinor: dto.unitCostMinor,
          totalCostMinor: this.money(quantity, dto.unitCostMinor),
          supplierName: dto.supplierName,
          referenceNumber: dto.referenceNumber,
          reason: dto.note,
          occurredAt: new Date(dto.purchaseDate),
        },
        average,
      );
      const updatedMaterial = await tx.material.findUniqueOrThrow({
        where: { id },
      });
      return { material: updatedMaterial, movement };
    });
  }
  async adjust(id: string, dto: AdjustmentDto, actor: Actor) {
    const allowed: InventoryMovementType[] = [
      InventoryMovementType.MANUAL_USAGE,
      InventoryMovementType.ADJUSTMENT_IN,
      InventoryMovementType.ADJUSTMENT_OUT,
      InventoryMovementType.WASTE,
      InventoryMovementType.RETURN_IN,
      InventoryMovementType.RETURN_OUT,
    ];
    if (!allowed.includes(dto.type))
      throw new BadRequestException('Invalid manual movement type');
    const amount = this.positive(dto.quantity);
    const incomingTypes: InventoryMovementType[] = [
      InventoryMovementType.ADJUSTMENT_IN,
      InventoryMovementType.RETURN_IN,
    ];
    const incoming = incomingTypes.includes(dto.type);
    const delta = incoming ? amount : amount.negated();
    return this.prisma.$transaction(async (tx) => {
      const material = await this.lock(tx, id);
      const movement = await this.apply(
        tx,
        material,
        delta,
        dto.type,
        actor.id,
        {
          unitCostMinor: material.weightedAverageCost,
          totalCostMinor: this.money(amount, material.weightedAverageCost),
          reason: dto.reason,
          referenceNumber: dto.referenceNumber,
        },
      );
      return {
        material: await tx.material.findUniqueOrThrow({ where: { id } }),
        movement,
      };
    });
  }
  async reverseMovement(id: string, reason: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const original = await tx.inventoryMovement.findUnique({
        where: { id },
        include: { reversal: true },
      });
      if (!original) throw new NotFoundException('Movement not found');
      if (original.type === InventoryMovementType.REVERSAL || original.reversal)
        throw new ConflictException(
          'Movement is already reversed or is a reversal',
        );
      const material = await this.lock(tx, original.materialId);
      let reversedAverage: number | undefined;
      if (
        original.type === InventoryMovementType.PURCHASE ||
        original.type === InventoryMovementType.OPENING_BALANCE
      ) {
        const remaining = material.currentStock.sub(original.quantityDelta);
        reversedAverage = remaining.lte(0)
          ? 0
          : material.currentStock
              .mul(material.weightedAverageCost)
              .sub(
                original.quantityDelta.mul(original.unitCostMinor ?? 0),
              )
              .div(remaining)
              .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
              .toNumber();
        reversedAverage = Math.max(0, reversedAverage);
      }
      return this.apply(
        tx,
        material,
        original.quantityDelta.negated(),
        InventoryMovementType.REVERSAL,
        actor.id,
        {
          unitCostMinor: original.unitCostMinor,
          totalCostMinor: original.totalCostMinor,
          appointmentId: original.appointmentId,
          reason,
          reversalOfId: original.id,
        },
        reversedAverage,
      );
    });
  }
  async movements(query: MovementQueryDto, fixedMaterialId?: string) {
    const range = this.range(query.from, query.to, false);
    const where: Prisma.InventoryMovementWhereInput = {
      materialId: fixedMaterialId ?? query.materialId,
      type: query.type,
      ...(range && { occurredAt: range }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.inventoryMovement.findMany({
        where,
        include: {
          material: {
            select: {
              id: true,
              sku: true,
              nameEn: true,
              nameFa: true,
              unit: true,
            },
          },
          performedBy: { select: { id: true, name: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.inventoryMovement.count({ where }),
    ]);
    return this.page(items, total, query);
  }
  recipe(serviceId: string) {
    return this.prisma.serviceMaterial.findMany({
      where: { serviceId },
      include: { material: true },
      orderBy: { material: { nameEn: 'asc' } },
    });
  }
  async replaceRecipe(serviceId: string, dto: ReplaceRecipeDto) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
    });
    if (!service) throw new NotFoundException('Service not found');
    const ids = dto.items.map((x) => x.materialId);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('Recipe contains duplicate materials');
    const materials = await this.prisma.material.findMany({
      where: { id: { in: ids }, isActive: true },
    });
    if (materials.length !== ids.length)
      throw new BadRequestException(
        'Recipe contains an inactive or unknown material',
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.serviceMaterial.deleteMany({ where: { serviceId } });
      if (dto.items.length)
        await tx.serviceMaterial.createMany({
          data: dto.items.map((x) => ({
            serviceId,
            materialId: x.materialId,
            expectedQuantity: this.positive(x.expectedQuantity),
            wastePercent: this.percent(x.wastePercent),
          })),
        });
    });
    return this.recipe(serviceId);
  }
  async serviceCost(serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      include: { materials: { include: { material: true } } },
    });
    if (!service) throw new NotFoundException('Service not found');
    const expectedMaterialCostMinor = service.materials.reduce(
      (sum, item) =>
        sum +
        this.money(
          this.withWaste(item.expectedQuantity, item.wastePercent),
          item.material.weightedAverageCost,
        ),
      0,
    );
    const expectedGrossMarginMinor =
      service.priceMinor - expectedMaterialCostMinor;
    return {
      serviceId,
      salePriceMinor: service.priceMinor,
      expectedMaterialCostMinor,
      expectedGrossMarginMinor,
      expectedMarginPercentage:
        service.priceMinor === 0
          ? null
          : Number(
              ((expectedGrossMarginMinor / service.priceMinor) * 100).toFixed(
                2,
              ),
            ),
      items: service.materials.map((x) => ({
        materialId: x.materialId,
        expectedQuantity: x.expectedQuantity,
        wastePercent: x.wastePercent,
        effectiveQuantity: this.withWaste(x.expectedQuantity, x.wastePercent),
        unitCostMinor: x.material.weightedAverageCost,
        expectedCostMinor: this.money(
          this.withWaste(x.expectedQuantity, x.wastePercent),
          x.material.weightedAverageCost,
        ),
      })),
    };
  }
  async completeAppointment(tx: Tx, appointmentId: string, actorId: string) {
    const existing = await tx.appointmentMaterialUsage.count({
      where: { appointmentId },
    });
    if (existing) return;
    const appointment = await tx.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        service: { include: { materials: { include: { material: true } } } },
      },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    for (const recipe of [...appointment.service.materials].sort((a, b) =>
      a.materialId.localeCompare(b.materialId),
    )) {
      const material = await this.lock(tx, recipe.materialId);
      const amount = this.withWaste(
        recipe.expectedQuantity,
        recipe.wastePercent,
      );
      const movement = await this.apply(
        tx,
        material,
        amount.negated(),
        InventoryMovementType.APPOINTMENT_USAGE,
        actorId,
        {
          appointmentId,
          unitCostMinor: material.weightedAverageCost,
          totalCostMinor: this.money(amount, material.weightedAverageCost),
          reason: 'Expected service recipe usage',
        },
      );
      await tx.appointmentMaterialUsage.create({
        data: {
          appointmentId,
          materialId: material.id,
          expectedQuantity: amount,
          actualQuantity: amount,
          appliedUnitCostMinor: material.weightedAverageCost,
          totalUsageCostMinor: movement.totalCostMinor ?? 0,
          recordedById: actorId,
        },
      });
    }
  }
  async appointmentUsage(appointmentId: string, actor: Actor) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    this.usageAccess(appointment, actor);
    const items = await this.prisma.appointmentMaterialUsage.findMany({
      where: { appointmentId },
      include: {
        material: {
          select: {
            id: true,
            sku: true,
            nameEn: true,
            nameFa: true,
            unit: true,
          },
        },
        recordedBy: { select: { id: true, name: true } },
      },
      orderBy: { material: { nameEn: 'asc' } },
    });
    return {
      appointmentId,
      totalMaterialCostMinor: items.reduce(
        (sum, x) => sum + x.totalUsageCostMinor,
        0,
      ),
      items,
    };
  }
  async recordActual(
    appointmentId: string,
    dto: RecordActualUsageDto,
    actor: Actor,
  ) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    this.usageAccess(appointment, actor);
    if (appointment.status !== AppointmentStatus.COMPLETED)
      throw new BadRequestException(
        'Usage can only be recorded for a completed appointment',
      );
    return this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        await tx.$queryRaw`SELECT id FROM appointment_material_usage WHERE "appointmentId" = ${appointmentId} AND "materialId" = ${item.materialId} FOR UPDATE`;
        const usage = await tx.appointmentMaterialUsage.findUnique({
          where: {
            appointmentId_materialId: {
              appointmentId,
              materialId: item.materialId,
            },
          },
        });
        if (!usage || usage.reversedAt)
          throw new NotFoundException(
            'Active appointment material usage not found',
          );
        const actual = this.positive(item.actualQuantity);
        const difference = actual.sub(usage.actualQuantity);
        if (!difference.isZero()) {
          const material = await this.lock(tx, item.materialId);
          await this.apply(
            tx,
            material,
            difference.negated(),
            difference.isPositive()
              ? InventoryMovementType.ADJUSTMENT_OUT
              : InventoryMovementType.ADJUSTMENT_IN,
            actor.id,
            {
              appointmentId,
              unitCostMinor: usage.appliedUnitCostMinor,
              totalCostMinor: this.money(
                difference.abs(),
                usage.appliedUnitCostMinor,
              ),
              reason: 'Actual versus expected appointment usage adjustment',
            },
          );
        }
        await tx.appointmentMaterialUsage.update({
          where: { id: usage.id },
          data: {
            actualQuantity: actual,
            totalUsageCostMinor: this.money(actual, usage.appliedUnitCostMinor),
            note: item.note,
            recordedById: actor.id,
          },
        });
      }
      return tx.appointmentMaterialUsage.findMany({
        where: { appointmentId },
        include: { material: true },
      });
    });
  }
  async reverseAppointmentUsage(
    appointmentId: string,
    dto: ReverseUsageDto,
    actor: Actor,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const usage = await tx.appointmentMaterialUsage.findMany({
        where: { appointmentId, reversedAt: null },
      });
      if (!usage.length)
        throw new ConflictException(
          'Appointment usage is absent or already reversed',
        );
      const movements = await tx.inventoryMovement.findMany({
        where: {
          appointmentId,
          type: {
            in: [
              InventoryMovementType.APPOINTMENT_USAGE,
              InventoryMovementType.ADJUSTMENT_IN,
              InventoryMovementType.ADJUSTMENT_OUT,
            ],
          },
          reversal: null,
        },
        orderBy: [{ materialId: 'asc' }, { createdAt: 'asc' }],
      });
      for (const original of movements) {
        const material = await this.lock(tx, original.materialId);
        await this.apply(
          tx,
          material,
          original.quantityDelta.negated(),
          InventoryMovementType.REVERSAL,
          actor.id,
          {
            appointmentId,
            unitCostMinor: original.unitCostMinor,
            totalCostMinor: original.totalCostMinor,
            reason: dto.reason,
            reversalOfId: original.id,
          },
        );
      }
      await tx.appointmentMaterialUsage.updateMany({
        where: { appointmentId, reversedAt: null },
        data: { reversedAt: new Date(), reversedById: actor.id },
      });
      return { appointmentId, reversedMovements: movements.length };
    });
  }
  async createCount(dto: CreateCountDto, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const materials = await tx.material.findMany({
        where: { isActive: true },
        orderBy: { id: 'asc' },
      });
      return tx.inventoryCount.create({
        data: {
          note: dto.note,
          createdById: actor.id,
          items: {
            create: materials.map((x) => ({
              materialId: x.id,
              expectedQuantity: x.currentStock,
            })),
          },
        },
        include: { items: { include: { material: true } } },
      });
    });
  }
  async count(id: string) {
    const count = await this.prisma.inventoryCount.findUnique({
      where: { id },
      include: {
        items: {
          include: { material: true },
          orderBy: { material: { nameEn: 'asc' } },
        },
        createdBy: { select: { id: true, name: true } },
        finalizedBy: { select: { id: true, name: true } },
      },
    });
    if (!count) throw new NotFoundException('Inventory count not found');
    return count;
  }
  async updateCount(id: string, dto: UpdateCountItemsDto) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM inventory_counts WHERE id = ${id} FOR UPDATE`;
      const count = await tx.inventoryCount.findUnique({ where: { id } });
      if (!count) throw new NotFoundException('Inventory count not found');
      if (count.status !== InventoryCountStatus.DRAFT)
        throw new ConflictException('Finalized counts cannot be edited');
      for (const item of dto.items) {
        const result = await tx.inventoryCountItem.updateMany({
          where: { countId: id, materialId: item.materialId },
          data: {
            countedQuantity: this.nonnegative(
              item.countedQuantity,
              'countedQuantity',
            ),
            note: item.note,
          },
        });
        if (result.count !== 1)
          throw new BadRequestException('Count item does not belong to session');
      }
    });
    return this.count(id);
  }
  async finalizeCount(id: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM inventory_counts WHERE id = ${id} FOR UPDATE`;
      const count = await tx.inventoryCount.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!count) throw new NotFoundException('Inventory count not found');
      if (count.status === InventoryCountStatus.FINALIZED) return count;
      if (count.items.some((x) => x.countedQuantity === null))
        throw new BadRequestException('Every material must be counted');
      for (const item of [...count.items].sort((a, b) =>
        a.materialId.localeCompare(b.materialId),
      )) {
        const material = await this.lock(tx, item.materialId);
        const difference = item.countedQuantity!.sub(material.currentStock);
        if (!difference.isZero())
          await this.apply(
            tx,
            material,
            difference,
            difference.isPositive()
              ? InventoryMovementType.ADJUSTMENT_IN
              : InventoryMovementType.ADJUSTMENT_OUT,
            actor.id,
            {
              unitCostMinor: material.weightedAverageCost,
              totalCostMinor: this.money(
                difference.abs(),
                material.weightedAverageCost,
              ),
              reason: `Inventory count ${id}`,
            },
          );
        await tx.inventoryCountItem.update({
          where: { id: item.id },
          data: { expectedQuantity: material.currentStock, difference },
        });
      }
      return tx.inventoryCount.update({
        where: { id },
        data: {
          status: InventoryCountStatus.FINALIZED,
          finalizedAt: new Date(),
          finalizedById: actor.id,
        },
        include: { items: true },
      });
    });
  }
  async summary(query: DateRangeQueryDto) {
    const range = this.range(query.from, query.to, true)!;
    const [materials, movements] = await Promise.all([
      this.prisma.material.findMany(),
      this.prisma.inventoryMovement.findMany({
        where: { occurredAt: range },
        include: {
          material: { select: { id: true, sku: true, nameEn: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const cost = (types: InventoryMovementType[]) =>
      movements
        .filter((x) => types.includes(x.type))
        .reduce((sum, x) => sum + (x.totalCostMinor ?? 0), 0);
    const usageByMaterial = new Map<
      string,
      {
        materialId: string;
        sku: string;
        nameEn: string;
        quantity: Prisma.Decimal;
        costMinor: number;
      }
    >();
    for (const movement of movements.filter(
      (x) =>
        x.type === InventoryMovementType.APPOINTMENT_USAGE ||
        x.type === InventoryMovementType.MANUAL_USAGE,
    )) {
      const row = usageByMaterial.get(movement.materialId) ?? {
        materialId: movement.materialId,
        sku: movement.material.sku,
        nameEn: movement.material.nameEn,
        quantity: new Prisma.Decimal(0),
        costMinor: 0,
      };
      row.quantity = row.quantity.add(movement.quantityDelta.abs());
      row.costMinor += movement.totalCostMinor ?? 0;
      usageByMaterial.set(movement.materialId, row);
    }
    return {
      totalInventoryValueMinor: materials.reduce(
        (sum, x) => sum + this.money(x.currentStock, x.weightedAverageCost),
        0,
      ),
      lowStockCount: materials.filter((x) => x.currentStock.lte(x.minimumStock))
        .length,
      outOfStockCount: materials.filter((x) => x.currentStock.lte(0)).length,
      purchaseCostMinor: cost([InventoryMovementType.PURCHASE]),
      usageCostMinor: cost([
        InventoryMovementType.APPOINTMENT_USAGE,
        InventoryMovementType.MANUAL_USAGE,
      ]),
      wasteCostMinor: cost([InventoryMovementType.WASTE]),
      highestCostMaterials: [...materials]
        .sort(
          (a, b) =>
            this.money(b.currentStock, b.weightedAverageCost) -
            this.money(a.currentStock, a.weightedAverageCost),
        )
        .slice(0, 5)
        .map((x) => ({
          materialId: x.id,
          sku: x.sku,
          valueMinor: this.money(x.currentStock, x.weightedAverageCost),
        })),
      highestUsageMaterials: [...usageByMaterial.values()]
        .sort((a, b) => b.costMinor - a.costMinor)
        .slice(0, 5),
      recentMovements: movements.slice(0, 10),
    };
  }
  async movementReport(
    query: DateRangeQueryDto,
    types: InventoryMovementType[],
  ) {
    const range = this.range(query.from, query.to, true)!;
    const where = { type: { in: types }, occurredAt: range };
    const [items, total, aggregate] = await Promise.all([
      this.prisma.inventoryMovement.findMany({
        where,
        include: { material: true },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.inventoryMovement.count({ where }),
      this.prisma.inventoryMovement.aggregate({
        where,
        _sum: { totalCostMinor: true },
      }),
    ]);
    return {
      ...this.page(items, total, query),
      totalCostMinor: aggregate._sum.totalCostMinor ?? 0,
    };
  }
  async usageReport(query: UsageReportQueryDto) {
    const range = this.range(query.from, query.to, true)!;
    const usage = await this.prisma.appointmentMaterialUsage.findMany({
      where: { createdAt: range },
      include: {
        material: true,
        appointment: {
          include: {
            service: true,
            employee: { select: { id: true, name: true } },
          },
        },
      },
    });
    const groups = new Map<
      string,
      {
        key: string;
        label: string;
        actualQuantity: Prisma.Decimal;
        expectedQuantity: Prisma.Decimal;
        costMinor: number;
        varianceQuantity: Prisma.Decimal;
      }
    >();
    for (const item of usage) {
      const target =
        query.groupBy === 'material'
          ? { key: item.materialId, label: item.material.nameEn }
          : query.groupBy === 'service'
            ? {
                key: item.appointment.serviceId,
                label: item.appointment.service.nameEn,
              }
            : query.groupBy === 'employee'
              ? {
                  key: item.appointment.employeeId,
                  label:
                    item.appointment.employee.name ??
                    item.appointment.employeeId,
                }
              : { key: item.appointmentId, label: item.appointmentId };
      const row = groups.get(target.key) ?? {
        ...target,
        actualQuantity: new Prisma.Decimal(0),
        expectedQuantity: new Prisma.Decimal(0),
        costMinor: 0,
        varianceQuantity: new Prisma.Decimal(0),
      };
      row.actualQuantity = row.actualQuantity.add(item.actualQuantity);
      row.expectedQuantity = row.expectedQuantity.add(item.expectedQuantity);
      row.varianceQuantity = row.actualQuantity.sub(row.expectedQuantity);
      row.costMinor += item.totalUsageCostMinor;
      groups.set(target.key, row);
    }
    const all = [...groups.values()].sort(
      (a, b) => b.costMinor - a.costMinor || a.key.localeCompare(b.key),
    );
    const items = all.slice(
      (query.page - 1) * query.limit,
      query.page * query.limit,
    );
    return this.page(items, all.length, query);
  }
  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM materials WHERE id = ${id} FOR UPDATE`;
    const material = await tx.material.findUnique({ where: { id } });
    if (!material) throw new NotFoundException('Material not found');
    return material;
  }
  private async apply(
    tx: Tx,
    material: {
      id: string;
      currentStock: Prisma.Decimal;
      weightedAverageCost: number;
    },
    delta: Prisma.Decimal,
    type: InventoryMovementType,
    actorId: string,
    extra: {
      unitCostMinor?: number | null;
      totalCostMinor?: number | null;
      appointmentId?: string | null;
      referenceNumber?: string;
      supplierName?: string;
      reason?: string;
      occurredAt?: Date;
      reversalOfId?: string;
    },
    newAverage?: number,
  ) {
    if (delta.isZero())
      throw new BadRequestException('Movement quantity cannot be zero');
    const resultingStock = material.currentStock.add(delta);
    if (
      resultingStock.isNegative() &&
      !(this.config.get<boolean>('inventory.allowNegativeStock') ?? false)
    )
      throw new ConflictException('Insufficient material stock');
    await tx.material.update({
      where: { id: material.id },
      data: { currentStock: resultingStock, weightedAverageCost: newAverage },
    });
    return tx.inventoryMovement.create({
      data: {
        materialId: material.id,
        type,
        quantityDelta: delta,
        resultingStock,
        performedById: actorId,
        ...extra,
      },
    });
  }
  private usageAccess(appointment: { employeeId: string }, actor: Actor) {
    if (
      actor.role === UserRole.CUSTOMER ||
      (actor.role === UserRole.EMPLOYEE && appointment.employeeId !== actor.id)
    )
      throw new ForbiddenException('Inventory usage is restricted');
  }
  private range(
    from?: string,
    to?: string,
    required = true,
  ): { gte: Date; lt: Date } | undefined {
    if (!from || !to) {
      if (required) throw new BadRequestException('from and to are required');
      return undefined;
    }
    const gte = new Date(from),
      lt = new Date(to);
    if (gte >= lt || lt.getTime() - gte.getTime() > 366 * 86400000)
      throw new BadRequestException(
        'Date range must be positive and no longer than 366 days',
      );
    return { gte, lt };
  }
  private decimal(value: string | Prisma.Decimal) {
    try {
      return new Prisma.Decimal(value);
    } catch {
      throw new BadRequestException('Invalid decimal quantity');
    }
  }
  private positive(value: string | Prisma.Decimal) {
    const result = this.decimal(value);
    if (result.lte(0) || result.decimalPlaces() > 6)
      throw new BadRequestException(
        'Quantity must be positive with at most 6 decimal places',
      );
    return result;
  }
  private nonnegative(value: string | Prisma.Decimal, field: string) {
    const result = this.decimal(value);
    if (result.isNegative() || result.decimalPlaces() > 6)
      throw new BadRequestException(
        `${field} must be non-negative with at most 6 decimal places`,
      );
    return result;
  }
  private percent(value: string | Prisma.Decimal) {
    const result = this.decimal(value);
    if (result.isNegative() || result.gt(100) || result.decimalPlaces() > 2)
      throw new BadRequestException('wastePercent must be between 0 and 100');
    return result;
  }
  private withWaste(quantity: Prisma.Decimal, percent: Prisma.Decimal) {
    return quantityWithWaste(quantity, percent);
  }
  private money(quantity: Prisma.Decimal, unitCost: number) {
    const value = new Prisma.Decimal(quantityCostMinor(quantity, unitCost));
    if (value.gt(2147483647))
      throw new BadRequestException(
        'Calculated cost exceeds supported integer range',
      );
    return value.toNumber();
  }
  private page<T>(
    items: T[],
    total: number,
    query: { page: number; limit: number },
  ) {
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
  private unique(error: unknown) {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    );
  }
}
