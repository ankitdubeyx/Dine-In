import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const HH_MM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const FSSAI_PATTERN = /^[0-9]{14}$/;

export class RestaurantTimingsDto {
  @ApiPropertyOptional({ example: '11:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'openTime must be HH:MM (24h IST)' })
  openTime?: string | null;

  @ApiPropertyOptional({ example: '23:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'closeTime must be HH:MM (24h IST)' })
  closeTime?: string | null;

  @ApiPropertyOptional({
    description: '0=Sun .. 6=Sat in Asia/Kolkata',
    example: [0, 1, 2, 3, 4, 5, 6],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  daysOpen?: number[];
}

export class DpdpSettingsDto {
  @ApiPropertyOptional({ example: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  retentionDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  privacyPolicyText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  termsText?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  cancellationNote?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  grievanceContactName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  grievanceContactEmail?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  grievanceContactPhone?: string | null;
}

export class RestaurantSettingsDto {
  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(28)
  defaultGstRate?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  serviceChargeEnabled?: boolean;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  serviceChargePercent?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  pricesIncludeTax?: boolean;

  @ApiPropertyOptional({ enum: ['first_scan_pending', 'staff_only'] })
  @IsOptional()
  @IsIn(['first_scan_pending', 'staff_only'])
  sessionOpenMode?: 'first_scan_pending' | 'staff_only';

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  rotateTokenOnClose?: boolean;

  @ApiPropertyOptional({ type: RestaurantTimingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => RestaurantTimingsDto)
  timings?: RestaurantTimingsDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  googleReviewUrl?: string | null;

  @ApiPropertyOptional({ type: DpdpSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DpdpSettingsDto)
  dpdp?: DpdpSettingsDto;
}

export class UpdateRestaurantDto {
  @ApiPropertyOptional({ example: 'Spice Garden Kitchen' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ example: '12 MG Road, Indiranagar, Bengaluru 560038' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @ApiPropertyOptional({ example: '29ABCDE1234F1Z5' })
  @IsOptional()
  @Matches(GSTIN_PATTERN, { message: 'Invalid 15-character Indian GSTIN' })
  gstin?: string | null;

  @ApiPropertyOptional({ example: '11223344556677' })
  @IsOptional()
  @Matches(FSSAI_PATTERN, { message: 'FSSAI number must be 14 digits' })
  fssaiNumber?: string | null;

  @ApiPropertyOptional({ example: '+919876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string | null;

  @ApiPropertyOptional({ type: RestaurantSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => RestaurantSettingsDto)
  settings?: RestaurantSettingsDto;
}

export class UpdateRestaurantStatusDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isOpen?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  acceptingOrders?: boolean;
}
