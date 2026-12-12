import { ApiProperty } from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';

export class StaffProfileDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  restaurantId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  email!: string | null;

  @ApiProperty({ nullable: true })
  phone!: string | null;

  @ApiProperty({ enum: StaffRole })
  role!: StaffRole;
}

export class AuthTokensResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  refreshToken!: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType!: 'Bearer';

  @ApiProperty({ description: 'Access token expiry in seconds', example: 900 })
  expiresInSeconds!: number;

  @ApiProperty({ type: StaffProfileDto })
  staff!: StaffProfileDto;
}
