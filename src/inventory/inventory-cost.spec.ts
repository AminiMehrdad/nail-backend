import { Prisma } from '@prisma/client';
import {
  quantityCostMinor,
  quantityWithWaste,
  weightedAverageCost,
} from './inventory-cost';
describe('inventory costing', () => {
  it('calculates weighted-average cost without floating point', () => {
    expect(
      weightedAverageCost(
        new Prisma.Decimal('10'),
        100,
        new Prisma.Decimal('10'),
        200,
      ),
    ).toBe(150);
  });
  it.each(['0', '-2'])(
    'uses purchase cost when existing stock is %s',
    (stock) => {
      expect(
        weightedAverageCost(
          new Prisma.Decimal(stock),
          999,
          new Prisma.Decimal('5'),
          275,
        ),
      ).toBe(275);
    },
  );
  it('rounds integer minor-unit costs half up', () => {
    expect(quantityCostMinor(new Prisma.Decimal('1.005'), 100)).toBe(101);
  });
  it('applies waste at six-decimal precision', () => {
    expect(
      quantityWithWaste(
        new Prisma.Decimal('8'),
        new Prisma.Decimal('12.5'),
      ).toString(),
    ).toBe('9');
  });
});
