import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { CreateTableDto, UpdateTableDto } from './dto/table.dto';
import { TablesService } from './tables.service';

@ApiTags('Tables')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('tables')
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get()
  @ApiOperation({ summary: 'List all restaurant tables with QR URLs' })
  list(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.tablesService.list(staff.restaurantId);
  }

  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Get('qr-sheet')
  @ApiOperation({
    summary: 'Download printable A4 PDF sheet with QR codes for all active tables',
  })
  async downloadQrSheet(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, filename } = await this.tablesService.downloadQrSheetPdf(
      staff.restaurantId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Roles(StaffRole.owner, StaffRole.manager)
  @Post()
  @ApiOperation({ summary: 'Create a new table with unguessable QR token' })
  create(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: CreateTableDto,
  ) {
    return this.tablesService.create(staff.restaurantId, staff.id, dto);
  }

  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch(':id')
  @ApiOperation({ summary: 'Update table number, name, capacity, or active flag' })
  update(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTableDto,
  ) {
    return this.tablesService.update(staff.restaurantId, staff.id, id, dto);
  }

  @Roles(StaffRole.owner, StaffRole.manager)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a table' })
  async remove(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tablesService.remove(staff.restaurantId, staff.id, id);
  }

  @Roles(StaffRole.owner, StaffRole.manager)
  @Post(':id/regenerate-qr')
  @ApiOperation({ summary: 'Regenerate unguessable QR token for a table' })
  regenerateQr(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tablesService.regenerateQr(staff.restaurantId, staff.id, id);
  }

  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Get(':id/qr')
  @ApiQuery({ name: 'format', required: false, enum: ['png', 'pdf'] })
  @ApiOperation({ summary: 'Download table QR code as PNG or printable PDF' })
  async downloadQr(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string = 'png',
    @Res() res: Response,
  ): Promise<void> {
    if (format !== 'png' && format !== 'pdf') {
      throw new BadRequestException("format must be 'png' or 'pdf'");
    }

    const result = await this.tablesService.downloadTableQr(
      staff.restaurantId,
      id,
      format,
    );
    res.setHeader('Content-Type', result.contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${result.filename}"`,
    );
    res.send(result.buffer);
  }
}
