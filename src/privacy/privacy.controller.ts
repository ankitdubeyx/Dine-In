import { Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { PrivacyService } from './privacy.service';

@ApiTags('Privacy (DPDP Act 2023)')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.owner, StaffRole.manager)
@Controller('privacy')
export class PrivacyController {
  constructor(private readonly privacyService: PrivacyService) {}

  @Post('anonymize-expired')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Run DPDP Act 2023 retention job to anonymize old customer phone numbers',
  })
  anonymizeExpired(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.privacyService.anonymizeExpiredPhones(
      staff.restaurantId,
      staff.id,
    );
  }
}
