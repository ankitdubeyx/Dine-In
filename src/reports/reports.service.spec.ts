import { PaymentMethod } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import {
  escapeCsvCell,
  getIstDateBucket,
  ReportsService,
} from './reports.service';

describe('ReportsService', () => {
  it('neutralizes CSV formula injection and quotes commas properly', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+123')).toBe("'+123");
    expect(escapeCsvCell('-100')).toBe("'-100");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('Paneer, Tikka')).toBe('"Paneer, Tikka"');
  });

  it('buckets dates in Asia/Kolkata IST for day, week, and month', () => {
    // 2026-12-12T20:00:00Z = 2026-12-13 01:30 IST (Sunday)
    const dt = new Date('2026-12-12T20:00:00Z');
    expect(getIstDateBucket(dt, 'day')).toBe('2026-12-13');
    expect(getIstDateBucket(dt, 'month')).toBe('2026-12');
    // Sunday Dec 13 belongs to week starting Monday Dec 7
    expect(getIstDateBucket(dt, 'week')).toBe('2026-12-07');
  });

  it('aggregates revenue, GST, payment split, AOV, and average rating', async () => {
    const prismaMock = {
      bill: {
        findMany: jest.fn().mockResolvedValue([
          {
            totalPaise: 50000,
            subtotalPaise: 47619,
            cgstPaise: 1190,
            sgstPaise: 1191,
            discountPaise: 0,
            serviceChargePaise: 0,
            paidAt: new Date('2026-12-12T10:00:00Z'),
            createdAt: new Date('2026-12-12T09:00:00Z'),
            payments: [{ method: PaymentMethod.upi, amountPaise: 50000 }],
          },
          {
            totalPaise: 30000,
            subtotalPaise: 28571,
            cgstPaise: 714,
            sgstPaise: 715,
            discountPaise: 0,
            serviceChargePaise: 0,
            paidAt: new Date('2026-12-12T12:00:00Z'),
            createdAt: new Date('2026-12-12T11:00:00Z'),
            payments: [{ method: PaymentMethod.cash, amountPaise: 30000 }],
          },
          {
            totalPaise: 20000,
            subtotalPaise: 19048,
            cgstPaise: 476,
            sgstPaise: 476,
            discountPaise: 0,
            serviceChargePaise: 0,
            paidAt: new Date('2026-12-12T13:00:00Z'),
            createdAt: new Date('2026-12-12T12:30:00Z'),
            payments: [{ method: PaymentMethod.due, amountPaise: 20000 }],
          },
        ]),
      },
      review: {
        findMany: jest.fn().mockResolvedValue([{ rating: 5 }, { rating: 4 }]),
      },
    };

    const service = new ReportsService(prismaMock as unknown as PrismaService);
    const summary = await service.getSummary('rest-1', { groupBy: 'day' });

    expect(summary.billsCount).toBe(3);
    expect(summary.totalRevenue).toBe(1000);
    expect(summary.averageOrderValue).toBe(333.33);
    expect(summary.paymentSplit).toEqual({
      cash: 300,
      upi: 500,
      card: 0,
      due: 200,
    });
    expect(summary.averageRating).toBe(4.5);
  });
});
