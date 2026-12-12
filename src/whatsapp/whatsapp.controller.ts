import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole, TableSession } from '@prisma/client';
import type { Request, Response } from 'express';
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
import {
  SubmitCustomerPhoneDto,
  UpdateBillCustomerPhoneDto,
} from './dto/whatsapp.dto';
import {
  type MetaWebhookPayload,
  WhatsappService,
} from './whatsapp.service';

@ApiTags('WhatsApp')
@Controller()
export class WhatsappController {
  constructor(private readonly whatsappService: WhatsappService) {}

  @UseGuards(SessionTokenGuard, RateLimitGuard)
  @RateLimit({
    keyPrefix: 'phone_submit',
    limit: 5,
    ipLimit: 15,
    windowSeconds: 60,
    scope: 'ip_and_session',
  })
  @Post('sessions/:id/phone')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity('session-token')
  @ApiOperation({
    summary:
      'Submit customer phone number and DPDP Act 2023 consent for WhatsApp bill delivery',
  })
  submitPhone(
    @CurrentSession() session: TableSession,
    @Body() dto: SubmitCustomerPhoneDto,
  ) {
    return this.whatsappService.submitCustomerPhone(session, dto);
  }

  @UseGuards(SessionTokenGuard)
  @AllowClosedSession()
  @Delete('sessions/:id/phone')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity('session-token')
  @ApiOperation({
    summary:
      'DPDP Act 2023 erasure: delete customer phone number from session and mask WhatsApp logs',
  })
  deletePhone(@CurrentSession() session: TableSession) {
    return this.whatsappService.deleteCustomerPhone(session);
  }

  @UseGuards(SessionTokenGuard, RateLimitGuard)
  @AllowClosedSession()
  @RateLimit({
    keyPrefix: 'wa_send',
    limit: 3,
    ipLimit: 10,
    windowSeconds: 300,
    scope: 'ip_and_session',
  })
  @Post('sessions/:id/send-bill-whatsapp')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity('session-token')
  @ApiOperation({
    summary:
      'Send bill PDF to customer WhatsApp (works before or after payment; returns wa.me fallback link)',
  })
  sendBillWhatsapp(@CurrentSession() session: TableSession) {
    return this.whatsappService.sendBillForSession(session);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @Patch('bills/:id/customer-phone')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff updates customer phone number at the counter' })
  updateCustomerPhone(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
    @Body() dto: UpdateBillCustomerPhoneDto,
  ) {
    return this.whatsappService.staffUpdateCustomerPhone(
      staff.restaurantId,
      staff.id,
      billId,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
  @Roles(StaffRole.owner, StaffRole.manager, StaffRole.waiter)
  @RateLimit({
    keyPrefix: 'wa_staff_send',
    limit: 20,
    windowSeconds: 60,
    scope: 'ip',
  })
  @Post('bills/:id/send-whatsapp')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff triggers WhatsApp bill PDF delivery for a bill' })
  staffSendWhatsapp(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) billId: string,
  ) {
    return this.whatsappService.staffSendBillToWhatsapp(
      staff.restaurantId,
      staff.id,
      billId,
    );
  }

  @Get('webhooks/whatsapp')
  @ApiOperation({ summary: 'Meta WhatsApp webhook verification challenge' })
  verifyWebhook(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') token: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ): void {
    const out = this.whatsappService.verifyWebhookChallenge(
      mode,
      token,
      challenge,
    );
    res.status(HttpStatus.OK).type('text/plain').send(out);
  }

  @Post('webhooks/whatsapp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Meta WhatsApp delivery status webhook' })
  receiveWebhook(
    @Req() req: Request & { rawBody?: Buffer },
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() payload: MetaWebhookPayload,
  ) {
    return this.whatsappService.handleMetaWebhook(
      req.rawBody,
      signature,
      payload,
    );
  }
}
