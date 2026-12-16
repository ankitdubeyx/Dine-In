import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole, TableSession } from '@prisma/client';
import type { Response } from 'express';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { RateLimitGuard } from '../rate-limit/rate-limit.guard';
import { AllowClosedSession } from '../sessions/decorators/allow-closed-session.decorator';
import { CurrentSession } from '../sessions/decorators/current-session.decorator';
import { SessionTokenGuard } from '../sessions/guards/session-token.guard';
import { BillsService } from './bills.service';
import {
  ApplyDiscountDto,
  ListBillsQueryDto,
  MarkBillPaidDto,
  OwnerCredentialsDto,
  VoidBillItemDto,
} from './dto/bill.dto';

@ApiTags('Bills')
@Controller()
export class BillsController {
  constructor(private readonly billsService: BillsService) {}

  @UseGuards(SessionTokenGuard, RateLimitGuard)
  @RateLimit({
    keyPrefix: 'bill_request',
    limit: 5,
    ipLimit: 15,
    windowSeconds: 60,
    scope: 'ip_and_session',
  })
  @Post('sessions/:id/request-bill')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity('session-token')
  @ApiOperation({ summary: 'Customer requests the itemised bill for their session' })
  requestBill(@CurrentSession() session: TableSession) {
    return this.billsService.requestBill(session);
  }

  @UseGuards(SessionTokenGuard)
  @AllowClosedSession()
  @Get('sessions/:id/bill')
  @ApiSecurity('session-token')
  @ApiOperation({ summary: 'Get itemised bill with GST breakdown' })
  getCustomerBill(@CurrentSession() session: TableSession) {
    return this.billsService.getCustomerBill(session);
  }

  @UseGuards(SessionTokenGuard)
  @AllowClosedSession()
  @Get('sessions/:id/bill/pdf')
  @ApiSecurity('session-token')
  @ApiOperation({ summary: 'Download session bill/tax invoice as PDF' })
  async getCustomerBillPdf(
    @CurrentSession() session: TableSession,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, filename } =
      await this.billsService.getCustomerBillPdf(session);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('bills/:id/pdf')
  @ApiQuery({ name: 'expires', required: true })
  @ApiQuery({ name: 'sig', required: true })
  @ApiOperation({
    summary: 'Download bill PDF using expiring HMAC-signed URL (for WhatsApp/share)',
  })
  async getSignedPdf(
    @Param('id', ParseUUIDPipe) billId: string,
    @Query('expires') expires: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, filename } = await this.billsService.getSignedBillPdf(
      billId,
      expires,
      sig,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Get('bills')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff list bills' })
  listBills(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query() query: ListBillsQueryDto,
  ) {
    return this.billsService.listBills(staff.restaurantId, query);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Get('bills/:id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff view single itemised bill' })
  getBill(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
  ) {
    return this.billsService.getBillForStaff(staff.restaurantId, billId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner)
  @Post('bills/:id/discount')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Owner applies a discount or coupon to an unpaid bill' })
  applyDiscount(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() dto: ApplyDiscountDto,
  ) {
    return this.billsService.applyDiscount(
      staff.restaurantId,
      staff.id,
      billId,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('bills/:id/void-item')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Void an item on an unpaid bill (audited)' })
  voidItem(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() dto: VoidBillItemDto,
  ) {
    return this.billsService.voidItem(
      staff.restaurantId,
      staff.id,
      billId,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Post('bills/:id/mark-paid')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary:
      'Record counter payment (cash/upi/card) and generate sequential FY invoice number',
  })
  markPaid(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() dto: MarkBillPaidDto,
  ) {
    return this.billsService.markPaid(
      staff.restaurantId,
      staff.id,
      billId,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner)
  @Post('bills/hard-reset')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary:
      'Owner-verified hard reset: deletes all bills, payments, orders, sessions, reviews & resets FY invoice counters',
  })
  hardResetTransactions(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: OwnerCredentialsDto,
  ) {
    return this.billsService.hardResetTransactionsByOwner(
      staff.restaurantId,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner)
  @Post('bills/:id/delete')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary:
      'Owner-verified deletion of a single bill & its session/orders/payments',
  })
  deleteTransaction(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() dto: OwnerCredentialsDto,
  ) {
    return this.billsService.deleteTransactionByOwner(
      staff.restaurantId,
      billId,
      dto,
    );
  }
}
