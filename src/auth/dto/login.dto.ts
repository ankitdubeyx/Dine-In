import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    description: 'Staff email address or Indian mobile number (10-digit or +91 E.164)',
    example: 'owner@mogalmangalam.in',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  identifier!: string;

  @ApiProperty({
    description: 'Staff password',
    minLength: 8,
    example: 'StrongPass123!',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({
    description: 'Optional restaurant slug (required only if multiple restaurants share the identifier)',
    example: 'mogal-mangalam',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  restaurantSlug?: string;
}
