export const WHATSAPP_PROVIDER_TOKEN = 'WHATSAPP_PROVIDER';
export const WHATSAPP_QUEUE_NAME = 'whatsapp';

export interface SendBillDocumentInput {
  toPhoneE164: string;
  billAmountInr: string;
  restaurantName: string;
  tableLabel: string;
  invoiceOrBillLabel: string;
  templateName: string;
  languageCode: string;
  pdfUrl: string;
  filename: string;
}

export interface SendBillDocumentResult {
  providerMessageId: string;
}

export interface WhatsAppProvider {
  readonly providerName: string;
  sendBillDocument(input: SendBillDocumentInput): Promise<SendBillDocumentResult>;
}

export interface SendBillJobPayload {
  whatsappMessageId: string;
  toPhoneE164: string;
  billAmountInr: string;
  restaurantName: string;
  tableLabel: string;
  invoiceOrBillLabel: string;
  templateName: string;
  languageCode: string;
  pdfUrl: string;
  filename: string;
}
