import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { EnvConfig } from '../../config/env.schema';
import type {
  SendBillDocumentInput,
  SendBillDocumentResult,
  WhatsAppProvider,
} from '../whatsapp-provider.interface';

@Injectable()
export class MetaCloudWhatsAppProvider implements WhatsAppProvider {
  readonly providerName = 'meta';
  private readonly accessToken: string;
  private readonly phoneNumberId: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.accessToken = this.configService.get('WHATSAPP_META_ACCESS_TOKEN', {
      infer: true,
    });
    this.phoneNumberId = this.configService.get(
      'WHATSAPP_META_PHONE_NUMBER_ID',
      { infer: true },
    );
  }

  async sendBillDocument(
    input: SendBillDocumentInput,
  ): Promise<SendBillDocumentResult> {
    if (!this.accessToken || !this.phoneNumberId) {
      throw new InternalServerErrorException(
        'WHATSAPP_META_ACCESS_TOKEN and WHATSAPP_META_PHONE_NUMBER_ID are required for meta provider',
      );
    }

    const recipient = input.toPhoneE164.replace(/^\+/, '');
    const endpoint = `https://graph.facebook.com/v21.0/${this.phoneNumberId}/messages`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'template',
        template: {
          name: input.templateName,
          language: { code: input.languageCode },
          components: [
            {
              type: 'header',
              parameters: [
                {
                  type: 'document',
                  document: {
                    link: input.pdfUrl,
                    filename: input.filename,
                  },
                },
              ],
            },
            {
              type: 'body',
              parameters: [
                { type: 'text', text: input.tableLabel },
                { type: 'text', text: input.billAmountInr },
                { type: 'text', text: input.restaurantName },
              ],
            },
          ],
        },
      }),
    });

    const data = (await response.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };

    if (!response.ok || !data.messages?.[0]?.id) {
      throw new Error(
        `Meta WhatsApp API error (${response.status}): ${data.error?.message ?? 'Unknown error'}`,
      );
    }

    return { providerMessageId: data.messages[0].id };
  }
}

export function verifyMetaWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedHex = signatureHeader.slice('sha256='.length);
  const expectedHex = createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
