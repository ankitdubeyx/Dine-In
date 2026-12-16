import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BillStatus, CouponType, PaymentMethod } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ApplyDiscountDto {
  @ApiPropertyOptional({ enum: CouponType, example: CouponType.percent })
  @IsOptional()
  @IsEnum(CouponType)
  type?: CouponType;

  @ApiPropertyOptional({
    description: 'Percentage (0-100) for percent, or INR rupees for flat',
    example: 10,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100000)
  value?: number;

  @ApiPropertyOptional({
    description: 'Optional coupon code to apply instead of manual discount',
    example: 'WELCOME10',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @ApiProperty({ example: 'Owner loyalty courtesy discount' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;
}

export class VoidBillItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderItemId!: string;

  @ApiProperty({ example: 'Dish returned / prepared wrong' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  reason!: string;
}

export class MarkBillPaidDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.upi })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({
    description: 'Amount in INR (defaults to remaining unpaid balance)',
    example: 546,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000000)
  amount?: number;

  @ApiPropertyOptional({ example: 'UPI/432198765432' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;
}

export class ListBillsQueryDto {
  @ApiPropertyOptional({ enum: BillStatus })
  @IsOptional()
  @IsEnum(BillStatus)
  status?: BillStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sessionId?: string;
}

export class OwnerCredentialsDto {
  @ApiProperty({
    description: 'Owner email or mobile number for re-verification',
    example: 'owner@mogalmangalam.in',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  ownerIdentifier!: string;

  @ApiProperty({
    description: 'Owner account password',
    example: 'MogalMangalam@2026',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
