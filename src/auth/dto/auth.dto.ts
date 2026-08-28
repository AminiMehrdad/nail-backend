import { IsPhoneNumber, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @IsPhoneNumber()
  phoneNumber!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(2)
  name!: string;
}

export class LoginDto {
  @IsPhoneNumber()
  phoneNumber!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
