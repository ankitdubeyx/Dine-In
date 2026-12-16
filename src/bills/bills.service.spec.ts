import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BillStatus,
  OrderStatus,
  PaymentMethod,
  Prisma,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { AuthService } from '../auth/auth.service';
import type { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { BillPdfService } from './bill-pdf.service';
import { BillsService } from './bills.service';

describe('BillsService', () => {
  let service: BillsService;
  let realtime: RealtimeService;
  let authServiceMock: { verifyOwnerCredentials: jest.Mock };
  let prismaMock: {
    restaurant: { findUniqueOrThrow: jest.Mock };
    order: { findMany: jest.Mock; update: jest.Mock; deleteMany: jest.Mock };
    orderItem: { findFirst: jest.Mock; update: jest.Mock };
    table: { findUnique: jest.Mock; updateMany: jest.Mock };
    tableSession: {
      update: jest.Mock;
      delete: jest.Mock;
      deleteMany: jest.Mock;
    };
    bill: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      deleteMany: jest.Mock;
    };
    payment: { create: jest.Mock; deleteMany: jest.Mock };
    whatsappMessage: { deleteMany: jest.Mock };
    review: { deleteMany: jest.Mock };
    coupon: { update: jest.Mock; updateMany: jest.Mock };
    invoiceCounter: { upsert: jest.Mock; deleteMany: jest.Mock };
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
  };

  const session: TableSession = {
    id: 'sess-1',
    restaurantId: 'rest-1',
    tableId: 'table-1',
    status: TableSessionStatus.active,
    sessionToken: 'tok-1',
    openedAt: new Date(),
    closedAt: null,
    customerPhone: null,
    whatsappConsent: false,
    whatsappConsentAt: null,
    phoneDeletedAt: null,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    realtime = new RealtimeService();
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'JWT_ACCESS_SECRET') return 'a'.repeat(32);
        if (key === 'APP_URL') return 'http://localhost:3000';
        return '';
      }),
    } as unknown as ConfigService;

    prismaMock = {
      restaurant: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'rest-1',
          name: 'Mogal Mangalam',
          address: 'MG Road',
          gstin: '29ABCDE1234F1Z5',
          fssaiNumber: '11223344556677',
          phone: '+919876543210',
          settings: { defaultGstRate: 5, pricesIncludeTax: false },
        }),
      },
      order: {
        findMany: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
      orderItem: { findFirst: jest.fn(), update: jest.fn() },
      table: {
        findUnique: jest.fn().mockResolvedValue({ number: 'T1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      tableSession: {
        update: jest.fn(),
        delete: jest.fn().mockResolvedValue({ id: 'sess-1' }),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      bill: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      payment: {
        create: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      whatsappMessage: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      review: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      coupon: {
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      invoiceCounter: {
        upsert: jest.fn(),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $queryRaw: jest.fn(),
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    authServiceMock = {
      verifyOwnerCredentials: jest.fn().mockResolvedValue({
        id: 'owner-1',
        restaurantId: 'rest-1',
        role: 'owner',
      }),
    };

    service = new BillsService(
      prismaMock as unknown as PrismaService,
      configService as never,
      { log: jest.fn() } as unknown as AuditService,
      realtime,
      new BillPdfService(),
      authServiceMock as unknown as AuthService,
    );
  });

  afterEach(() => {
    realtime.onModuleDestroy();
  });

  it('blocks requestBill when unaccepted placed orders still exist', async () => {
    prismaMock.order.findMany.mockResolvedValue([
      {
        status: OrderStatus.placed,
        items: [{ isVoided: false, lineTotalPaise: 10000, gstRate: 5 }],
      },
    ]);

    await expect(service.requestBill(session)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects markPaid if bill is already paid', async () => {
    prismaMock.bill.findFirst.mockResolvedValue({
      id: 'bill-1',
      status: BillStatus.paid,
      payments: [],
      session,
    });

    await expect(
      service.markPaid('rest-1', 'staff-1', 'bill-1', {
        method: PaymentMethod.cash,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('generates sequential FY invoice number on markPaid inside transaction', async () => {
    prismaMock.$queryRaw.mockResolvedValueOnce([{ last_sequence: 7 }]);
    const inv = await service.generateNextInvoiceNumber(
      prismaMock as unknown as never,
      'rest-1',
      new Date('2026-12-12T10:00:00Z'),
    );
    expect(inv).toBe('2026-27/0007');
  });

  it('recovers gracefully from P2002 race condition on concurrent getCustomerBill', async () => {
    prismaMock.order.findMany.mockResolvedValue([]);
    prismaMock.bill.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'bill-raced',
        restaurantId: 'rest-1',
        sessionId: 'sess-1',
      })
      .mockResolvedValueOnce({
        id: 'bill-raced',
        restaurantId: 'rest-1',
        sessionId: 'sess-1',
        invoiceNumber: null,
        status: BillStatus.open,
        pricesIncludeTax: false,
        discountType: null,
        discountValue: null,
        discountReason: null,
        menuTotalPaise: 0,
        subtotalPaise: 0,
        grossDiscountPaise: 0,
        discountPaise: 0,
        serviceChargePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        roundOffPaise: 0,
        totalPaise: 0,
        payments: [],
        restaurant: {
          name: 'Mogal Mangalam',
          address: 'MG Road',
          gstin: '29ABCDE1234F1Z5',
          fssaiNumber: '11223344556677',
          phone: '+919876543210',
        },
        session: {
          primaryTable: { number: 'T8', name: 'Main Hall' },
          attachedTables: [],
          orders: [],
        },
        paidAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

    prismaMock.bill.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );
    prismaMock.bill.update.mockResolvedValueOnce({ id: 'bill-raced' });

    const res = await service.getCustomerBill(session);
    expect(res.id).toBe('bill-raced');
    expect(prismaMock.bill.update).toHaveBeenCalledTimes(1);
  });

  it('rejects transaction deletion when owner verification fails', async () => {
    authServiceMock.verifyOwnerCredentials.mockRejectedValueOnce(
      new UnauthorizedException('Invalid owner ID or password'),
    );

    await expect(
      service.deleteTransactionByOwner('rest-1', 'bill-1', {
        ownerIdentifier: 'wrong@mogalmangalam.in',
        password: 'bad',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('deletes a single transaction and frees its table when owner credentials verify', async () => {
    prismaMock.bill.findFirst.mockResolvedValueOnce({
      id: 'bill-1',
      restaurantId: 'rest-1',
      sessionId: 'sess-1',
      invoiceNumber: '2026-27/0001',
      status: BillStatus.paid,
      totalPaise: 50000,
      session: {
        id: 'sess-1',
        tableId: 'table-1',
        primaryTable: { id: 'table-1', number: 'T1' },
      },
    });

    const result = await service.deleteTransactionByOwner('rest-1', 'bill-1', {
      ownerIdentifier: 'owner@mogalmangalam.in',
      password: 'MogalMangalam@2026',
    });

    expect(result).toEqual({
      deletedBillId: 'bill-1',
      deletedSessionId: 'sess-1',
    });
    expect(prismaMock.table.updateMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1', currentSessionId: 'sess-1' },
      data: { currentSessionId: null },
    });
    expect(prismaMock.tableSession.delete).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
    });
  });

  it('hard resets all restaurant transactions when owner credentials verify', async () => {
    const result = await service.hardResetTransactionsByOwner('rest-1', {
      ownerIdentifier: 'owner@mogalmangalam.in',
      password: 'MogalMangalam@2026',
    });

    expect(result).toEqual({
      reset: true,
      deleted: {
        payments: 2,
        whatsappMessages: 1,
        reviews: 1,
        bills: 2,
        orders: 3,
        sessions: 2,
        invoiceCounters: 1,
      },
    });
    expect(prismaMock.table.updateMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1' },
      data: { currentSessionId: null },
    });
    expect(prismaMock.coupon.updateMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1' },
      data: { usedCount: 0 },
    });
  });
});
