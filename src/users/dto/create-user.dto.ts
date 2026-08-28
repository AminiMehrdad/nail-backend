import {
  IsEnum,
  IsBoolean,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MinLength,
} from 'class-validator';
import { UserRole } from '../../auth/auth.constants';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateUserDto {
  @IsPhoneNumber()
  phoneNumber!: string;
  @IsString()
  password!: string;
  @IsString()
  @MinLength(2)
  name!: string;
  @IsEnum(UserRole)
  role!: UserRole;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UserQueryDto extends PaginationDto {
  @IsOptional() @IsEnum(UserRole) role?: UserRole;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsString() search?: string;
}
