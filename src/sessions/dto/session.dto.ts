import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ResolveTableDto {
  @ApiProperty({ example: '4', description: 'Table number printed on table tent (e.g. 4 or T4)' })
  @IsString()
  @MaxLength(20)
  tableNumber!: string;
}

export class OpenSessionDto {
  @ApiPropertyOptional({ example: 'Window party of 4' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class CloseSessionDto {
  @ApiPropertyOptional({
    description: 'Owner/manager override to close a session with unpaid orders',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class MoveSessionDto {
  @ApiProperty({ format: 'uuid', description: 'Destination table ID' })
  @IsUUID()
  targetTableId!: string;
}

export class MergeTablesDto {
  @ApiProperty({ format: 'uuid', description: 'Source table ID to merge from' })
  @IsUUID()
  sourceTableId!: string;

  @ApiProperty({ format: 'uuid', description: 'Target active/pending session ID' })
  @IsUUID()
  targetSessionId!: string;
}
