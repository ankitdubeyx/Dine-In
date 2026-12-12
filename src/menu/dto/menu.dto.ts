import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VegTag } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const HH_MM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateCategoryDto {
  @ApiProperty({ example: 'Starters' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: 'Hot tandoor & pan-tossed appetizers' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: '12:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableFrom must be HH:MM (24h IST)' })
  availableFrom?: string | null;

  @ApiPropertyOptional({ example: '23:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableTo must be HH:MM (24h IST)' })
  availableTo?: string | null;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Starters' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableFrom must be HH:MM (24h IST)' })
  availableFrom?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableTo must be HH:MM (24h IST)' })
  availableTo?: string | null;
}

export class CreateMenuItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ example: 'Paneer Tikka' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'Chargrilled cottage cheese with spices' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ description: 'Base price in INR (rupees)', example: 280 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  price!: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isVeg?: boolean;

  @ApiPropertyOptional({ enum: VegTag, example: VegTag.veg })
  @IsOptional()
  @IsEnum(VegTag)
  vegTag?: VegTag;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  supportsSpiceLevel?: boolean;

  @ApiPropertyOptional({ example: ['mild', 'medium', 'spicy'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  spiceLevels?: string[];

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ example: '11:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableFrom must be HH:MM (24h IST)' })
  availableFrom?: string | null;

  @ApiPropertyOptional({ example: '23:00', nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableTo must be HH:MM (24h IST)' })
  availableTo?: string | null;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Optional item-specific GST percentage override (e.g. 5 or 18)',
    nullable: true,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(28)
  gstRate?: number | null;
}

export class UpdateMenuItemDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ description: 'Price in INR (rupees)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  price?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isVeg?: boolean;

  @ApiPropertyOptional({ enum: VegTag })
  @IsOptional()
  @IsEnum(VegTag)
  vegTag?: VegTag;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  supportsSpiceLevel?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  spiceLevels?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableFrom must be HH:MM (24h IST)' })
  availableFrom?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(HH_MM_PATTERN, { message: 'availableTo must be HH:MM (24h IST)' })
  availableTo?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(28)
  gstRate?: number | null;
}

export class ToggleItemAvailabilityDto {
  @ApiProperty({ example: false })
  @IsBoolean()
  isAvailable!: boolean;
}

export class CreateVariantDto {
  @ApiProperty({ example: 'Full' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;

  @ApiPropertyOptional({
    description: 'Price delta in INR added to base item price',
    example: 120,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-10000)
  @Max(100000)
  priceDelta?: number;

  @ApiPropertyOptional({
    description: 'Optional absolute price override in INR for this variant',
    example: 390,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  absolutePrice?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateVariantDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(-10000)
  @Max(100000)
  priceDelta?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  absolutePrice?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class CreateAddonDto {
  @ApiPropertyOptional({ example: 'Extra Toppings' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  groupName?: string;

  @ApiProperty({ example: 'Extra Butter' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ description: 'Addon price in INR', example: 35 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10000)
  price!: number;

  @ApiPropertyOptional({ example: 3, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxSelect?: number | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateAddonDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  groupName?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10000)
  price?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxSelect?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
