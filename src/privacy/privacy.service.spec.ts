import { ConfigService } from '@nestjs/config';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { PrivacyService } from './privacy.service';

describe('PrivacyService (DPDP retention)', () => {
  it('anonymizes expired session phones and masks whatsapp_messages', async () => {
    const prismaMock: Record<string, unknown> = {
      restaurant: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'rest-1', settings: { dpdp: { retentionDays: 30 } } },
        ]),
      },
      tableSession: {
        findMany: jest.fn().mockResolvedValue([{ id: 's-old-1' }, { id: 's-old-2' }]),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      whatsappMessage: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };
    const configService = {
      get: jest.fn().mockReturnValue('test'),
    } as unknown as ConfigService;
    const auditMock = { log: jest.fn() };

    const service = new PrivacyService(
      prismaMock as unknown as PrismaService,
      configService as never,
      auditMock as unknown as AuditService,
    );

    const res = await service.anonymizeExpiredPhones('rest-1', 'owner-1');
    expect(res.sessionsAnonymized).toBe(2);
    expect(res.messagesMasked).toBe(2);
    expect(auditMock.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'dpdp.retention_anonymize' }),
      expect.anything(),
    );
  });
});
