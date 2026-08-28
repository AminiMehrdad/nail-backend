import { Prisma } from '@prisma/client';
export function quantityCostMinor(
  quantity: Prisma.Decimal,
  unitCostMinor: number,
): number {
  return quantity
    .abs()
    .mul(unitCostMinor)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}
export function weightedAverageCost(
  currentStock: Prisma.Decimal,
  currentCost: number,
  purchasedQuantity: Prisma.Decimal,
  purchaseCost: number,
): number {
  if (currentStock.lte(0)) return purchaseCost;
  return currentStock
    .mul(currentCost)
    .add(purchasedQuantity.mul(purchaseCost))
    .div(currentStock.add(purchasedQuantity))
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}
export function quantityWithWaste(
  quantity: Prisma.Decimal,
  wastePercent: Prisma.Decimal,
): Prisma.Decimal {
  return quantity
    .mul(wastePercent.div(100).add(1))
    .toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
}
