import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsDecimal,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { InventoryMovementType, MeasurementUnit } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
const quantity = { decimal_digits: '0,6', force_decimal: false };
export class CreateMaterialDto {
  @IsString() @MinLength(2) nameEn!: string;
  @IsString() @MinLength(2) nameFa!: string;
  @IsOptional() @IsString() descriptionEn?: string;
  @IsOptional() @IsString() descriptionFa?: string;
  @IsString() @MinLength(1) sku!: string;
  @IsString() @MinLength(1) category!: string;
  @IsEnum(MeasurementUnit) unit!: MeasurementUnit;
  @IsOptional() @IsDecimal(quantity) openingStock = '0';
  @IsDecimal(quantity) minimumStock!: string;
  @IsOptional() @IsDecimal(quantity) targetStock?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  openingUnitCostMinor = 0;
}
export class UpdateMaterialDto {
  @IsOptional() @IsString() @MinLength(2) nameEn?: string;
  @IsOptional() @IsString() @MinLength(2) nameFa?: string;
  @IsOptional() @IsString() descriptionEn?: string;
  @IsOptional() @IsString() descriptionFa?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsDecimal(quantity) minimumStock?: string;
  @IsOptional() @IsDecimal(quantity) targetStock?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class MaterialQueryDto extends PaginationDto {
  @IsOptional()
  @Transform(({ value }) => parseBoolean(value))
  @IsBoolean()
  active?: boolean;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsEnum(MeasurementUnit) unit?: MeasurementUnit;
  @IsOptional() @IsString() search?: string;
  @IsOptional()
  @Transform(({ value }) => parseBoolean(value))
  @IsBoolean()
  lowStock?: boolean;
  @IsOptional()
  @Transform(({ value }) => parseBoolean(value))
  @IsBoolean()
  outOfStock?: boolean;
}
export class PurchaseDto {
  @IsDecimal(quantity) quantity!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(2147483647) unitCostMinor!: number;
  @IsString() @MinLength(1) supplierName!: string;
  @IsString() @MinLength(1) referenceNumber!: string;
  @IsDateString() purchaseDate!: string;
  @IsOptional() @IsString() note?: string;
}
export class AdjustmentDto {
  @IsEnum(InventoryMovementType) type!: InventoryMovementType;
  @IsDecimal(quantity) quantity!: string;
  @IsString() @MinLength(2) reason!: string;
  @IsOptional() @IsString() referenceNumber?: string;
}
export class MovementQueryDto extends PaginationDto {
  @IsOptional() @IsEnum(InventoryMovementType) type?: InventoryMovementType;
  @IsOptional() @IsString() materialId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
export class RecipeItemDto {
  @IsString() materialId!: string;
  @IsDecimal(quantity) expectedQuantity!: string;
  @IsOptional()
  @IsDecimal({ decimal_digits: '0,2', force_decimal: false })
  wastePercent = '0';
}
export class ReplaceRecipeDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemDto)
  items!: RecipeItemDto[];
}
export class ActualUsageItemDto {
  @IsString() materialId!: string;
  @IsDecimal(quantity) actualQuantity!: string;
  @IsOptional() @IsString() note?: string;
}
export class RecordActualUsageDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActualUsageItemDto)
  items!: ActualUsageItemDto[];
}
export class ReverseUsageDto {
  @IsString() @MinLength(2) reason!: string;
}
export class CreateCountDto {
  @IsOptional() @IsString() note?: string;
}
export class CountItemDto {
  @IsString() materialId!: string;
  @IsDecimal(quantity) countedQuantity!: string;
  @IsOptional() @IsString() note?: string;
}
export class UpdateCountItemsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CountItemDto)
  items!: CountItemDto[];
}
export class DateRangeQueryDto extends PaginationDto {
  @IsDateString() from!: string;
  @IsDateString() to!: string;
}
export class UsageReportQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsIn(['material', 'service', 'employee', 'appointment'])
  groupBy: 'material' | 'service' | 'employee' | 'appointment' = 'material';
}
function parseBoolean(value: unknown): unknown {
  return value === 'true' ? true : value === 'false' ? false : value;
}
