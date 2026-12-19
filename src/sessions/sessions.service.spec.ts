import { BadRequestException } from '@nestjs/common';
import { OrderStatus, StaffRole, TableSessionStatus } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { SessionsService } from './sessions.service';

describe('SessionsService', () => {
  let service: SessionsService;
  let realtime: RealtimeService;
  let prismaMock: {
    restaurant: { findUnique: jest.Mock; findUniqueOrThrow: jest.Mock };
    table: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    tableSession: {
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    order: { findMany: jest.Mock; update: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    realtime = new RealtimeService();
    prismaMock = {
      restaurant: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
      table: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      tableSession: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      order: { findMany: jest.fn(), update: jest.fn() },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    const restaurantsService = new RestaurantsService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      { upload: jest.fn(), delete: jest.fn() },
    );

    service = new SessionsService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      realtime,
      restaurantsService,
    );
  });

  afterEach(() => {
    realtime.onModuleDestroy();
  });

  it('creates pending session on first scan when sessionOpenMode is first_scan_pending', async () => {
    prismaMock.restaurant.findUnique.mockResolvedValue({
      id: 'rest-1',
      name: 'Mogal Mangalam',
      slug: 'mogal-mangalam',
      logoUrl: null,
      fssaiNumber: '11223344556677',
      isOpen: true,
      acceptingOrders: true,
      settings: { sessionOpenMode: 'first_scan_pending' },
    });
    prismaMock.table.findFirst.mockResolvedValue({
      id: 't-1',
      number: 'T1',
      name: null,
      capacity: 4,
      currentSessionId: null,
    });
    prismaMock.table.findUnique.mockResolvedValue({
      id: 't-1',
      currentSession: null,
    });
    prismaMock.tableSession.create.mockResolvedValue({
      id: 'sess-1',
      status: TableSessionStatus.pending,
      sessionToken: 'tok-1',
      openedAt: new Date(),
    });

    const res = await service.handleQrScan('mogal-mangalam', 'qr-1');
    expect(res.session?.status).toBe(TableSessionStatus.pending);
    expect(res.session?.canOrder).toBe(true);
  });

  it('does not create session on scan when sessionOpenMode is staff_only', async () => {
    prismaMock.restaurant.findUnique.mockResolvedValue({
      id: 'rest-1',
      name: 'Mogal Mangalam',
      slug: 'mogal-mangalam',
      logoUrl: null,
      fssaiNumber: null,
      isOpen: true,
      acceptingOrders: true,
      settings: { sessionOpenMode: 'staff_only' },
    });
    prismaMock.table.findFirst.mockResolvedValue({
      id: 't-1',
      number: 'T1',
      name: null,
      capacity: 4,
      currentSessionId: null,
    });

    const res = await service.handleQrScan('mogal-mangalam', 'qr-1');
    expect(res.session).toBeNull();
    expect(prismaMock.tableSession.create).not.toHaveBeenCalled();
  });

  it('prevents closing session with unpaid active orders unless senior staff forces close', async () => {
    prismaMock.tableSession.findFirst.mockResolvedValue({
      id: 'sess-1',
      restaurantId: 'rest-1',
      status: TableSessionStatus.active,
      attachedTables: [{ id: 't-1', number: 'T1' }],
      orders: [{ id: 'o-1', status: OrderStatus.served }],
    });

    await expect(
      service.closeSession('rest-1', 'waiter-1', StaffRole.waiter, 'sess-1', true),
    ).rejects.toThrow(BadRequestException);

    prismaMock.restaurant.findUniqueOrThrow.mockResolvedValue({
      settings: { rotateTokenOnClose: true },
    });
    prismaMock.tableSession.update.mockResolvedValue({
      id: 'sess-1',
      status: TableSessionStatus.closed,
    });

    await service.closeSession(
      'rest-1',
      'mgr-1',
      StaffRole.manager,
      'sess-1',
      true,
    );

    expect(prismaMock.table.update).toHaveBeenCalledWith({
      where: { id: 't-1' },
      data: {
        currentSessionId: null,
        qrToken: expect.any(String),
      },
    });
  });

  it('merges multiple source table orders into target session with non-colliding roundNumbers', async () => {
    prismaMock.table.findMany.mockResolvedValue([
      {
        id: 't-2',
        restaurantId: 'rest-1',
        currentSessionId: 'sess-src-1',
        currentSession: {
          id: 'sess-src-1',
          status: TableSessionStatus.active,
        },
      },
      {
        id: 't-3',
        restaurantId: 'rest-1',
        currentSessionId: 'sess-src-2',
        currentSession: {
          id: 'sess-src-2',
          status: TableSessionStatus.active,
        },
      },
    ]);
    prismaMock.tableSession.findFirst.mockResolvedValue({
      id: 'sess-target',
      restaurantId: 'rest-1',
      status: TableSessionStatus.active,
      orders: [{ roundNumber: 1 }, { roundNumber: 2 }],
    });
    prismaMock.order.findMany
      .mockResolvedValueOnce([
        { id: 'o-src-1', roundNumber: 1, status: OrderStatus.accepted },
      ])
      .mockResolvedValueOnce([
        { id: 'o-src-2', roundNumber: 1, status: OrderStatus.accepted },
      ]);

    const res = await service.mergeTables(
      'rest-1',
      'waiter-1',
      ['t-2', 't-3'],
      'sess-target',
    );
    expect(res.movedOrdersCount).toBe(2);
    expect(res.sourceTableIds).toEqual(['t-2', 't-3']);
    expect(prismaMock.order.update).toHaveBeenCalledWith({
      where: { id: 'o-src-1' },
      data: { sessionId: 'sess-target', roundNumber: 3 },
    });
    expect(prismaMock.order.update).toHaveBeenCalledWith({
      where: { id: 'o-src-2' },
      data: { sessionId: 'sess-target', roundNumber: 4 },
    });
    expect(prismaMock.table.update).toHaveBeenCalledWith({
      where: { id: 't-2' },
      data: { currentSessionId: 'sess-target' },
    });
    expect(prismaMock.table.update).toHaveBeenCalledWith({
      where: { id: 't-3' },
      data: { currentSessionId: 'sess-target' },
    });
  });

  it('resolves table number (e.g. 4 or T4) to its active QR token', async () => {
    prismaMock.restaurant.findUnique.mockResolvedValue({
      id: 'rest-1',
      slug: 'mogal-mangalam',
      name: 'Mogal Mangalam',
    });
    prismaMock.table.findFirst.mockResolvedValue({
      id: 't-4',
      number: 'T4',
      name: 'Window',
      qrToken: 'secret-t4-token',
    });

    const res = await service.resolveTableByNumber('mogal-mangalam', '4');
    expect(res.tableNumber).toBe('T4');
    expect(res.qrToken).toBe('secret-t4-token');
  });
});
