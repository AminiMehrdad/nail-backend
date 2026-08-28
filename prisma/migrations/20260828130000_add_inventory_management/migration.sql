-- CreateEnum
CREATE TYPE "MeasurementUnit" AS ENUM ('PIECE', 'MILLILITER', 'LITER', 'GRAM', 'KILOGRAM');

-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('OPENING_BALANCE', 'PURCHASE', 'APPOINTMENT_USAGE', 'MANUAL_USAGE', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'WASTE', 'RETURN_IN', 'RETURN_OUT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "InventoryCountStatus" AS ENUM ('DRAFT', 'FINALIZED');

-- CreateTable
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameFa" TEXT NOT NULL,
    "descriptionEn" TEXT,
    "descriptionFa" TEXT,
    "sku" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "currentStock" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "minimumStock" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "targetStock" DECIMAL(18,6),
    "weightedAverageCost" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "type" "InventoryMovementType" NOT NULL,
    "quantityDelta" DECIMAL(18,6) NOT NULL,
    "unitCostMinor" INTEGER,
    "totalCostMinor" INTEGER,
    "resultingStock" DECIMAL(18,6) NOT NULL,
    "appointmentId" TEXT,
    "referenceNumber" TEXT,
    "supplierName" TEXT,
    "reason" TEXT,
    "performedById" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversalOfId" TEXT,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_materials" (
    "serviceId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "expectedQuantity" DECIMAL(18,6) NOT NULL,
    "wastePercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_materials_pkey" PRIMARY KEY ("serviceId","materialId")
);

-- CreateTable
CREATE TABLE "appointment_material_usage" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "expectedQuantity" DECIMAL(18,6) NOT NULL,
    "actualQuantity" DECIMAL(18,6) NOT NULL,
    "appliedUnitCostMinor" INTEGER NOT NULL,
    "totalUsageCostMinor" INTEGER NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "reversedAt" TIMESTAMPTZ(3),
    "reversedById" TEXT,

    CONSTRAINT "appointment_material_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_counts" (
    "id" TEXT NOT NULL,
    "status" "InventoryCountStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "finalizedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" TIMESTAMPTZ(3),

    CONSTRAINT "inventory_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_count_items" (
    "id" TEXT NOT NULL,
    "countId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "expectedQuantity" DECIMAL(18,6) NOT NULL,
    "countedQuantity" DECIMAL(18,6),
    "difference" DECIMAL(18,6),
    "note" TEXT,

    CONSTRAINT "inventory_count_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "materials_sku_key" ON "materials"("sku");

-- CreateIndex
CREATE INDEX "materials_isActive_category_unit_idx" ON "materials"("isActive", "category", "unit");

-- CreateIndex
CREATE INDEX "materials_currentStock_minimumStock_idx" ON "materials"("currentStock", "minimumStock");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_movements_reversalOfId_key" ON "inventory_movements"("reversalOfId");

-- CreateIndex
CREATE INDEX "inventory_movements_materialId_createdAt_idx" ON "inventory_movements"("materialId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_movements_type_occurredAt_idx" ON "inventory_movements"("type", "occurredAt");

-- CreateIndex
CREATE INDEX "inventory_movements_appointmentId_idx" ON "inventory_movements"("appointmentId");

-- CreateIndex
CREATE INDEX "inventory_movements_performedById_occurredAt_idx" ON "inventory_movements"("performedById", "occurredAt");

-- CreateIndex
CREATE INDEX "service_materials_materialId_idx" ON "service_materials"("materialId");

-- CreateIndex
CREATE INDEX "appointment_material_usage_materialId_createdAt_idx" ON "appointment_material_usage"("materialId", "createdAt");

-- CreateIndex
CREATE INDEX "appointment_material_usage_recordedById_createdAt_idx" ON "appointment_material_usage"("recordedById", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "appointment_material_usage_appointmentId_materialId_key" ON "appointment_material_usage"("appointmentId", "materialId");

-- CreateIndex
CREATE INDEX "inventory_counts_status_createdAt_idx" ON "inventory_counts"("status", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_count_items_materialId_idx" ON "inventory_count_items"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_count_items_countId_materialId_key" ON "inventory_count_items"("countId", "materialId");

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "inventory_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_materials" ADD CONSTRAINT "service_materials_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_materials" ADD CONSTRAINT "service_materials_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_material_usage" ADD CONSTRAINT "appointment_material_usage_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_material_usage" ADD CONSTRAINT "appointment_material_usage_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_material_usage" ADD CONSTRAINT "appointment_material_usage_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_material_usage" ADD CONSTRAINT "appointment_material_usage_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_finalizedById_fkey" FOREIGN KEY ("finalizedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_count_items" ADD CONSTRAINT "inventory_count_items_countId_fkey" FOREIGN KEY ("countId") REFERENCES "inventory_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_count_items" ADD CONSTRAINT "inventory_count_items_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "materials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "materials" ADD CONSTRAINT "materials_stock_threshold_check" CHECK ("minimumStock" >= 0 AND ("targetStock" IS NULL OR "targetStock" >= 0) AND "weightedAverageCost" >= 0);
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_quantity_check" CHECK ("quantityDelta" <> 0 AND ("unitCostMinor" IS NULL OR "unitCostMinor" >= 0) AND ("totalCostMinor" IS NULL OR "totalCostMinor" >= 0));
ALTER TABLE "service_materials" ADD CONSTRAINT "service_materials_quantity_check" CHECK ("expectedQuantity" > 0 AND "wastePercent" >= 0 AND "wastePercent" <= 100);
ALTER TABLE "appointment_material_usage" ADD CONSTRAINT "appointment_material_usage_quantity_check" CHECK ("expectedQuantity" > 0 AND "actualQuantity" >= 0 AND "appliedUnitCostMinor" >= 0 AND "totalUsageCostMinor" >= 0);
ALTER TABLE "inventory_count_items" ADD CONSTRAINT "inventory_count_items_quantity_check" CHECK ("expectedQuantity" >= 0 AND ("countedQuantity" IS NULL OR "countedQuantity" >= 0));

CREATE FUNCTION reject_inventory_movement_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'inventory movements are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER inventory_movements_immutable
BEFORE UPDATE OR DELETE ON "inventory_movements"
FOR EACH ROW EXECUTE FUNCTION reject_inventory_movement_mutation();
