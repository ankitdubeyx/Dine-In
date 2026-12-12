import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Audit')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.owner, StaffRole.manager)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiQuery({ name: 'entity', required: false })
  @ApiQuery({ name: 'entityId', required: false })
  @ApiQuery({ name: 'actorId', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'limit', required: false, example: 50 })
  @ApiOperation({ summary: 'View restaurant audit logs (owner/manager)' })
  async list(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query('entity') entity?: string,
    @Query('entityId') entityId?: string,
    @Query('actorId') actorId?: string,
    @Query('action') action?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const parsedLimit = Math.min(Math.max(Number(limitRaw ?? 50) || 50, 1), 200);

    return this.prisma.auditLog.findMany({
      where: {
        restaurantId: staff.restaurantId,
        ...(entity ? { entity } : {}),
        ...(entityId ? { entityId } : {}),
        ...(actorId ? { actorId } : {}),
        ...(action ? { action } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: parsedLimit,
      include: {
        actor: {
          select: { id: true, name: true, role: true },
        },
      },
    });
  }
}
