import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TableSession, WhatsappMessageStatus } from '@prisma/client';
import type { Queue } from 'bullmq';
import { AuditService } from '../audit/audit.service';
import { BillsService } from '../bills/bills.service';
import { normalizeIndianPhone } from '../common/utils/phone.util';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import type {
  SubmitCustomerPhoneDto,
  UpdateBillCustomerPhoneDto,
} from './dto/whatsapp.dto';
import { verifyMetaWebhookSignature } from './providers/meta-cloud-whatsapp.provider';
import {
  type SendBillJobPayload,
  WHATSAPP_PROVIDER_TOKEN,
  WHATSAPP_QUEUE_NAME,
  type WhatsAppProvider,
} from './whatsapp-provider.interface';

export interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        statuses?: Array<{
          id?: string;
          status?: string;
          errors?: Array<{ title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly templateName: string;
  private readonly templateLanguage: string;
  private readonly metaAppSecret: string;
  private readonly webhookVerifyToken: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly auditService: AuditService,
    private readonly billsService: BillsService,
    @Inject(WHATSAPP_PROVIDER_TOKEN)
    private readonly provider: WhatsAppProvider,
    @Optional()
    @InjectQueue(WHATSAPP_QUEUE_NAME)
    private readonly queue?: Queue<SendBillJobPayload>,
  ) {
    this.templateName = this.configService.get('WHATSAPP_BILL_TEMPLATE_NAME', {
      infer: true,
    });
    this.templateLanguage = this.configService.get(
      'WHATSAPP_TEMPLATE_LANGUAGE',
      { infer: true },
    );
    this.metaAppSecret = this.configService.get('WHATSAPP_META_APP_SECRET', {
      infer: true,
    });
    this.webhookVerifyToken = this.configService.get(
      'WHATSAPP_META_WEBHOOK_VERIFY_TOKEN',
      { infer: true },
    );
  }

  async submitCustomerPhone(
    session: TableSession,
    dto: SubmitCustomerPhoneDto,
  ) {
    if (!dto.whatsappConsent) {
      throw new BadRequestException(
        'Explicit consent (whatsappConsent: true) is required under DPDP Act 2023 to store your phone number',
      );
    }

    const normalized = normalizeIndianPhone(dto.phone);
    if (!normalized) {
      throw new BadRequestException(
        'Phone must be a valid Indian mobile number (10-digit or +91 E.164)',
      );
    }

    const consentAt = new Date();
    await this.prisma.tableSession.update({
      where: { id: session.id },
      data: {
        customerPhone: normalized,
        whatsappConsent: true,
        whatsappConsentAt: consentAt,
        phoneDeletedAt: null,
      },
    });

    return {
      sessionId: session.id,
      phone: normalized,
      whatsappConsent: true,
      whatsappConsentAt: consentAt,
      purpose:
        'Your phone number will be used solely to send your itemised bill PDF via WhatsApp.',
    };
  }

  async deleteCustomerPhone(session: TableSession) {
    const deletedAt = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.tableSession.update({
        where: { id: session.id },
        data: {
          customerPhone: null,
          whatsappConsent: false,
          phoneDeletedAt: deletedAt,
        },
      });

      const bill = await tx.bill.findUnique({
        where: { sessionId: session.id },
        select: { id: true },
      });

      if (bill) {
        await tx.whatsappMessage.updateMany({
          where: { billId: bill.id },
          data: { phone: 'REDACTED' },
        });
      }
    });

    return {
      sessionId: session.id,
      phoneDeleted: true,
      phoneDeletedAt: deletedAt,
    };
  }

  async staffUpdateCustomerPhone(
    restaurantId: string,
    actorId: string,
    billId: string,
    dto: UpdateBillCustomerPhoneDto,
  ) {
    const bill = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
      include: { session: true },
    });
    if (!bill) {
      throw new NotFoundException('Bill not found');
    }

    const normalized = normalizeIndianPhone(dto.phone);
    if (!normalized) {
      throw new BadRequestException(
        'Phone must be a valid Indian mobile number (10-digit or +91 E.164)',
      );
    }

    const consent = dto.whatsappConsent ?? true;
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      await tx.tableSession.update({
        where: { id: bill.sessionId },
        data: {
          customerPhone: normalized,
          whatsappConsent: consent,
          whatsappConsentAt: consent ? now : null,
          phoneDeletedAt: null,
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'bill.customer_phone_update',
          entity: 'bill',
          entityId: billId,
          before: {
            hadPhone: Boolean(bill.session.customerPhone),
            whatsappConsent: bill.session.whatsappConsent,
          },
          after: {
            whatsappConsent: consent,
          },
        },
        tx,
      );
    });

    return {
      billId,
      sessionId: bill.sessionId,
      phone: normalized,
      whatsappConsent: consent,
    };
  }

  async sendBillForSession(session: TableSession) {
    const freshSession = await this.prisma.tableSession.findUnique({
      where: { id: session.id },
    });
    if (!freshSession) {
      throw new NotFoundException('Table session not found');
    }

    if (!freshSession.customerPhone || !freshSession.whatsappConsent) {
      throw new BadRequestException(
        'Customer phone number and WhatsApp consent are required before sending the bill',
      );
    }

    const bill = await this.billsService.getCustomerBill(freshSession);
    if (bill.items.length === 0) {
      throw new BadRequestException('Cannot send an empty bill');
    }

    return this.dispatchBillWhatsapp(
      freshSession.restaurantId,
      freshSession.customerPhone,
      bill,
    );
  }

  async staffSendBillToWhatsapp(
    restaurantId: string,
    actorId: string,
    billId: string,
  ) {
    const billRecord = await this.prisma.bill.findFirst({
      where: { id: billId, restaurantId },
      include: { session: true },
    });
    if (!billRecord) {
      throw new NotFoundException('Bill not found');
    }
    if (
      !billRecord.session.customerPhone ||
      !billRecord.session.whatsappConsent
    ) {
      throw new BadRequestException(
        'Customer phone number and WhatsApp consent are required before sending the bill',
      );
    }

    const bill = await this.billsService.getBillForStaff(restaurantId, billId);
    const result = await this.dispatchBillWhatsapp(
      restaurantId,
      billRecord.session.customerPhone,
      bill,
    );

    await this.auditService.log({
      restaurantId,
      actorId,
      action: 'bill.whatsapp_send',
      entity: 'bill',
      entityId: billId,
      after: { whatsappMessageId: result.whatsappMessageId },
    });

    return result;
  }

  async processSendBillJob(payload: SendBillJobPayload): Promise<void> {
    try {
      const res = await this.provider.sendBillDocument({
        toPhoneE164: payload.toPhoneE164,
        billAmountInr: payload.billAmountInr,
        restaurantName: payload.restaurantName,
        tableLabel: payload.tableLabel,
        invoiceOrBillLabel: payload.invoiceOrBillLabel,
        templateName: payload.templateName,
        languageCode: payload.languageCode,
        pdfUrl: payload.pdfUrl,
        filename: payload.filename,
      });

      await this.prisma.whatsappMessage.update({
        where: { id: payload.whatsappMessageId },
        data: {
          status: WhatsappMessageStatus.sent,
          providerMessageId: res.providerMessageId,
          sentAt: new Date(),
          error: null,
        },
      });
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await this.prisma.whatsappMessage.update({
        where: { id: payload.whatsappMessageId },
        data: {
          status: WhatsappMessageStatus.failed,
          error: errorMsg.slice(0, 500),
        },
      });
      this.logger.warn({
        msg: 'WhatsApp bill send failed',
        whatsappMessageId: payload.whatsappMessageId,
        error: errorMsg,
      });
      throw err;
    }
  }

  verifyWebhookChallenge(
    mode: string | undefined,
    token: string | undefined,
    challenge: string | undefined,
  ): string {
    if (
      mode === 'subscribe' &&
      this.webhookVerifyToken &&
      token === this.webhookVerifyToken &&
      challenge
    ) {
      return challenge;
    }
    throw new ForbiddenException('Invalid WhatsApp webhook verification token');
  }

  async handleMetaWebhook(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
    payload: MetaWebhookPayload,
  ) {
    if (this.metaAppSecret) {
      if (
        !rawBody ||
        !verifyMetaWebhookSignature(
          rawBody,
          signatureHeader,
          this.metaAppSecret,
        )
      ) {
        throw new ForbiddenException('Invalid Meta webhook signature');
      }
    }

    let updatedCount = 0;
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const st of change.value?.statuses ?? []) {
          if (!st.id || !st.status) continue;
          const mapped = this.mapMetaStatus(st.status);
          if (!mapped) continue;

          const errText =
            st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? null;

          const res = await this.prisma.whatsappMessage.updateMany({
            where: { providerMessageId: st.id },
            data: {
              status: mapped,
              ...(errText ? { error: errText.slice(0, 500) } : {}),
            },
          });
          updatedCount += res.count;
        }
      }
    }

    return { received: true, updatedCount };
  }

  private async dispatchBillWhatsapp(
    restaurantId: string,
    toPhoneE164: string,
    bill: Awaited<ReturnType<BillsService['getCustomerBill']>>,
  ) {
    const pdfDownloadUrl = this.billsService.buildSignedPdfUrl(bill.id);
    const billAmountInr = bill.total.toFixed(2);
    const invoiceOrBillLabel = bill.invoiceNumber ?? `Table ${bill.tableLabel}`;
    const filename = bill.invoiceNumber
      ? `invoice-${bill.invoiceNumber.replace('/', '-')}.pdf`
      : `bill-${bill.tableLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    const digits = toPhoneE164.replace(/^\+/, '');
    const waText = `Hi, here is your bill of INR ${billAmountInr} from ${bill.restaurant.name} (${invoiceOrBillLabel}). Download PDF: ${pdfDownloadUrl}`;
    const waMeUrl = `https://wa.me/${digits}?text=${encodeURIComponent(waText)}`;

    const msgRecord = await this.prisma.whatsappMessage.create({
      data: {
        restaurantId,
        billId: bill.id,
        phone: toPhoneE164,
        status: WhatsappMessageStatus.queued,
        provider: this.provider.providerName,
        templateName: this.templateName,
      },
    });

    const jobPayload: SendBillJobPayload = {
      whatsappMessageId: msgRecord.id,
      toPhoneE164,
      billAmountInr,
      restaurantName: bill.restaurant.name,
      tableLabel: bill.tableLabel,
      invoiceOrBillLabel,
      templateName: this.templateName,
      languageCode: this.templateLanguage,
      pdfUrl: pdfDownloadUrl,
      filename,
    };

    if (this.queue) {
      await this.queue.add('send-bill', jobPayload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      });
      return {
        whatsappMessageId: msgRecord.id,
        status: WhatsappMessageStatus.queued,
        provider: this.provider.providerName,
        pdfDownloadUrl,
        waMeUrl,
      };
    }

    // Inline fallback when BULLMQ_ENABLED=false (e.g., unit/e2e test environments without Redis)
    await this.processSendBillJob(jobPayload);
    return {
      whatsappMessageId: msgRecord.id,
      status: WhatsappMessageStatus.sent,
      provider: this.provider.providerName,
      pdfDownloadUrl,
      waMeUrl,
    };
  }

  private mapMetaStatus(status: string): WhatsappMessageStatus | null {
    switch (status.toLowerCase()) {
      case 'sent':
        return WhatsappMessageStatus.sent;
      case 'delivered':
        return WhatsappMessageStatus.delivered;
      case 'read':
        return WhatsappMessageStatus.read;
      case 'failed':
        return WhatsappMessageStatus.failed;
      default:
        return null;
    }
  }
}
