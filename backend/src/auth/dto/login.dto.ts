import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, IsNotEmpty } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Registered email address',
  })
  @IsEmail({}, { message: 'Must be a valid email address' })
  email!: string;

  @ApiProperty({
    example: 'StrongPass1!',
    description: 'Account password',
  })
  @IsString()
  @IsNotEmpty({ message: 'Password must not be empty' })
  password!: string;
}
