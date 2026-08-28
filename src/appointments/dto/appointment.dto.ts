import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';
import { AppointmentStatus } from '@prisma/client';
import { PaginationDto } from '../../common/dto/pagination.dto';
export class CreateAppointmentDto {
  @IsString() serviceId!: string;
  @IsString() employeeId!: string;
  @IsDateString() startsAt!: string;
  @IsOptional() @IsString() customerId?: string;
  @IsOptional() @IsString() customerNote?: string;
  @IsOptional() @IsString() adminNote?: string;
}
export class AppointmentQueryDto extends PaginationDto {
  @IsOptional() @IsEnum(AppointmentStatus) status?: AppointmentStatus;
  @IsOptional() @IsString() customerId?: string;
  @IsOptional() @IsString() employeeId?: string;
  @IsOptional() @IsString() serviceId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
export class UpdateAppointmentDto {
  @IsOptional() @IsEnum(AppointmentStatus) status?: AppointmentStatus;
  @IsOptional() @IsString() employeeId?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsString() adminNote?: string;
}
export class CancelAppointmentDto {
  @IsOptional() @IsString() reason?: string;
}
