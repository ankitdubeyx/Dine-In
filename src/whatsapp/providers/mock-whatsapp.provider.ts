import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  SendBillDocumentInput,
  SendBillDocumentResult,
  WhatsAppProvider,
} from '../whatsapp-provider.interface';

@Injectable()
export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly providerName = 'mock';
  private readonly logger = new Logger(MockWhatsAppProvider.name);

  async sendBillDocument(
    input: SendBillDocumentInput,
  ): Promise<SendBillDocumentResult> {
    const maskedPhone = `***${input.toPhoneE164.slice(-4)}`;
    const providerMessageId = `mock-wamid-${randomUUID()}`;

    this.logger.log({
      msg: 'Mock WhatsApp bill document dispatched',
      providerMessageId,
      to: maskedPhone,
      restaurantName: input.restaurantName,
      billAmountInr: input.billAmountInr,
      templateName: input.templateName,
      filename: input.filename,
    });

    return { providerMessageId };
  }
}
