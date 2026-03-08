import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength, MaxLength, Matches } from 'class-validator';

export class RegisterDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Valid email address — used as unique login identifier',
  })
  @IsEmail({}, { message: 'Must be a valid email address' })
  email!: string;

  @ApiProperty({
    example: 'StrongPass1!',
    minLength: 8,
    maxLength: 72,
    description:
      'At least 8 chars, max 72 (bcrypt hard limit). ' +
      'Must include: one uppercase letter, one digit, one special character.',
  })
  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  @MaxLength(72, { message: 'Password must not exceed 72 characters (bcrypt limit)' })
  @Matches(/[A-Z]/, { message: 'Password must contain at least one uppercase letter' })
  @Matches(/\d/, { message: 'Password must contain at least one digit' })
  @Matches(/[!@#$%^&*()\-_=+\[\]{};':"\\|,.<>/?`~]/, {
    message: 'Password must contain at least one special character',
  })
  password!: string;
}
