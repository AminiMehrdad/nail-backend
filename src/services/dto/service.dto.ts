import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateServiceDto {
  @IsString() @MinLength(2) nameEn!: string;
  @IsString() @MinLength(2) nameFa!: string;
  @IsOptional() @IsString() descriptionEn?: string;
  @IsOptional() @IsString() descriptionFa?: string;
  @Type(() => Number) @IsInt() @Min(1) durationMinutes!: number;
  @Type(() => Number) @IsInt() @Min(0) priceMinor!: number;
}
export class UpdateServiceDto {
  @IsOptional() @IsString() @MinLength(2) nameEn?: string;
  @IsOptional() @IsString() @MinLength(2) nameFa?: string;
  @IsOptional() @IsString() descriptionEn?: string;
  @IsOptional() @IsString() descriptionFa?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) durationMinutes?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) priceMinor?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class ServiceQueryDto extends PaginationDto {
  @IsOptional() @Type(() => Boolean) @IsBoolean() isActive?: boolean;
}
export class AssignServicesDto {
  @IsArray()
  @IsString({ each: true })
  serviceIds!: string[];
}
