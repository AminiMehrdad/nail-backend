import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateAvailabilityDto {
  @IsString() employeeId!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday!: number;
  @Type(() => Number) @IsInt() @Min(0) @Max(1439) startMinute!: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(1440) endMinute!: number;
}
export class UpdateAvailabilityDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(6) weekday?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class CreateBlockDto {
  @IsString() employeeId!: string;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
  @IsOptional() @IsString() reason?: string;
}
export class SlotQueryDto {
  @IsString() serviceId!: string;
  @IsOptional() @IsString() employeeId?: string;
  @IsDateString() from!: string;
  @IsOptional() @IsDateString() to?: string;
}
