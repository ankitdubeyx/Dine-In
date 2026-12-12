import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderPlacedBy, OrderStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class OrderItemInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  menuItemId!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  addonIds?: string[];

  @ApiProperty({ example: 2, minimum: 1, maximum: 50 })
  @IsInt()
  @Min(1)
  @Max(50)
  quantity!: number;

  @ApiPropertyOptional({ example: 'medium' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  spiceLevel?: string;

  @ApiPropertyOptional({ example: 'No onion, extra crisp' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  notes?: string;
}

export class PlaceOrderDto {
  @ApiProperty({ type: [OrderItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];

  @ApiPropertyOptional({ example: 'Serve starters first' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class StaffCreateOrderDto extends PlaceOrderDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sessionId!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  autoAccept?: boolean;
}

export class RejectOrderDto {
  @ApiProperty({ example: 'Tandoor oven closed for the night' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason!: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ example: 'Customer requested cancellation before prep' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: [OrderStatus.preparing, OrderStatus.served] })
  @IsIn([OrderStatus.preparing, OrderStatus.served])
  status!: typeof OrderStatus.preparing | typeof OrderStatus.served;
}

export class ListOrdersQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sessionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tableId?: string;

  @ApiPropertyOptional({ enum: OrderPlacedBy })
  @IsOptional()
  @IsEnum(OrderPlacedBy)
  placedBy?: OrderPlacedBy;
}
