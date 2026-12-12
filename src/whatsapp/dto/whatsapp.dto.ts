import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SubmitCustomerPhoneDto {
  @ApiProperty({
    description: 'Indian mobile number (10-digit or +91 E.164)',
    example: '+919876543210',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;

  @ApiProperty({
    description:
      'Explicit DPDP Act 2023 consent to receive the bill PDF via WhatsApp',
    example: true,
  })
  @IsBoolean()
  whatsappConsent!: boolean;
}

export class UpdateBillCustomerPhoneDto {
  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  whatsappConsent?: boolean;
}
