import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { ReportRangeQueryDto, TopItemsQueryDto } from './dto/report.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.owner, StaffRole.manager)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('summary')
  @ApiOperation({
    summary:
      'Sales summary by day/week/month (IST), payment method split, AOV, and rating',
  })
  getSummary(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query() query: ReportRangeQueryDto,
  ) {
    return this.reportsService.getSummary(staff.restaurantId, query);
  }

  @Get('top-items')
  @ApiOperation({ summary: 'Top-selling menu items by quantity and revenue' })
  getTopItems(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query() query: TopItemsQueryDto,
  ) {
    return this.reportsService.getTopItems(
      staff.restaurantId,
      query.from,
      query.to,
      query.limit ?? 10,
    );
  }

  @Get('export.csv')
  @ApiOperation({ summary: 'Export paid GST invoices as RFC-4180 CSV' })
  async exportCsv(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query() query: ReportRangeQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.reportsService.exportInvoicesCsv(
      staff.restaurantId,
      query.from,
      query.to,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="invoices-report.csv"',
    );
    res.send(csv);
  }
}
