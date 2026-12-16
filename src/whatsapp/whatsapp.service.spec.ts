import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  TableSession,
  TableSessionStatus,
  WhatsappMessageStatus,
} from '@prisma/client';
import { createHmac } from 'node:crypto';
import type { AuditService } from '../audit/audit.service';
import type { BillsService } from '../bills/bills.service';
import type { PrismaService } from '../prisma/prisma.service';
import { MockWhatsAppProvider } from './providers/mock-whatsapp.provider';
import { WhatsappService } from './whatsapp.service';

describe('WhatsappService', () => {
  let service: WhatsappService;
  let prismaMock: {
    tableSession: { findUnique: jest.Mock; update: jest.Mock };
    bill: { findUnique: jest.Mock; findFirst: jest.Mock };
    whatsappMessage: {
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let billsMock: {
    getCustomerBill: jest.Mock;
    buildSignedPdfUrl: jest.Mock;
  };

  const session: TableSession = {
    id: 'sess-1',
    restaurantId: 'rest-1',
    tableId: 'table-1',
    status: TableSessionStatus.bill_requested,
    sessionToken: 'tok-1',
    openedAt: new Date(),
    closedAt: null,
    customerPhone: '+919876543210',
    whatsappConsent: true,
    whatsappConsentAt: new Date(),
    phoneDeletedAt: null,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    const configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          WHATSAPP_BILL_TEMPLATE_NAME: 'restaurant_bill_utility',
          WHATSAPP_TEMPLATE_LANGUAGE: 'en',
          WHATSAPP_META_APP_SECRET: 'meta-secret-123',
          WHATSAPP_META_WEBHOOK_VERIFY_TOKEN: 'verify-tok-123',
        };
        return map[key] ?? '';
      }),
    } as unknown as ConfigService;

    prismaMock = {
      tableSession: {
        findUnique: jest.fn().mockResolvedValue(session),
        update: jest.fn(),
      },
      bill: {
        findUnique: jest.fn().mockResolvedValue({ id: 'bill-1' }),
        findFirst: jest.fn(),
      },
      whatsappMessage: {
        create: jest.fn().mockResolvedValue({ id: 'wm-1' }),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    billsMock = {
      getCustomerBill: jest.fn().mockResolvedValue({
        id: 'bill-1',
        invoiceNumber: null,
        tableLabel: 'T1',
        total: 420,
        restaurant: { name: 'Mogal Mangalam' },
        items: [{ itemName: 'Paneer Tikka' }],
      }),
      buildSignedPdfUrl: jest
        .fn()
        .mockReturnValue('http://localhost:3000/api/v1/bills/bill-1/pdf?sig=x'),
    };

    service = new WhatsappService(
      prismaMock as unknown as PrismaService,
      configService as never,
      { log: jest.fn() } as unknown as AuditService,
      billsMock as unknown as BillsService,
      new MockWhatsAppProvider(),
    );
  });

  it('requires explicit DPDP whatsappConsent=true when submitting phone', async () => {
    await expect(
      service.submitCustomerPhone(session, {
        phone: '9876543210',
        whatsappConsent: false,
      }),
    ).rejects.toThrow(BadRequestException);

    const res = await service.submitCustomerPhone(session, {
      phone: '9876543210',
      whatsappConsent: true,
    });
    expect(res.phone).toBe('+919876543210');
  });

  it('sends bill PDF before payment and returns wa.me fallback link', async () => {
    const res = await service.sendBillForSession(session);

    expect(res.status).toBe(WhatsappMessageStatus.sent);
    expect(res.waMeUrl).toContain('https://wa.me/919876543210?text=');
    expect(res.pdfDownloadUrl).toContain('/bills/bill-1/pdf');
    expect(prismaMock.whatsappMessage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'wm-1' },
        data: expect.objectContaining({
          status: WhatsappMessageStatus.sent,
          providerMessageId: expect.stringMatching(/^mock-wamid-/),
        }),
      }),
    );
  });

  it('masks whatsapp_messages and clears session phone on DPDP delete', async () => {
    const res = await service.deleteCustomerPhone(session);
    expect(res.phoneDeleted).toBe(true);
    expect(prismaMock.whatsappMessage.updateMany).toHaveBeenCalledWith({
      where: { billId: 'bill-1' },
      data: { phone: 'REDACTED' },
    });
  });

  it('verifies Meta webhook HMAC signature and updates delivery status', async () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [{ id: 'wamid-99', status: 'delivered' }],
              },
            },
          ],
        },
      ],
    };
    const rawBody = Buffer.from(JSON.stringify(payload), 'utf8');
    const validSig =
      'sha256=' +
      createHmac('sha256', 'meta-secret-123').update(rawBody).digest('hex');

    await expect(
      service.handleMetaWebhook(rawBody, 'sha256=bad', payload),
    ).rejects.toThrow(ForbiddenException);

    const ok = await service.handleMetaWebhook(rawBody, validSig, payload);
    expect(ok.updatedCount).toBe(1);
    expect(prismaMock.whatsappMessage.updateMany).toHaveBeenCalledWith({
      where: { providerMessageId: 'wamid-99' },
      data: { status: WhatsappMessageStatus.delivered },
    });
  });
});
