import { IsPhoneNumber, IsString, Length, MinLength } from 'class-validator';
export class RequestResetDto {
  @IsPhoneNumber() phoneNumber!: string;
}
export class ConfirmResetDto {
  @IsPhoneNumber() phoneNumber!: string;
  @IsString() @Length(6, 6) code!: string;
  @IsString() @MinLength(8) password!: string;
}
