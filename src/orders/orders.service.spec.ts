import { BadRequestException } from '@nestjs/common';
import {
  OrderPlacedBy,
  OrderStatus,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { RestaurantsService } from '../restaurants/restaurants.service';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;
  let realtime: RealtimeService;
  let prismaMock: {
    order: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    restaurant: { findUniqueOrThrow: jest.Mock };
    menuItem: { findMany: jest.Mock };
    table: { findUnique: jest.Mock };
    tableSession: { update: jest.Mock };
    $transaction: jest.Mock;
  };

  const baseSession: TableSession = {
    id: 'sess-1',
    restaurantId: 'rest-1',
    tableId: 'table-1',
    status: TableSessionStatus.pending,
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

  const sampleMenuItem = {
    id: 'item-1',
    restaurantId: 'rest-1',
    categoryId: 'cat-1',
    name: 'Butter Chicken',
    pricePaise: 32000,
    isAvailable: true,
    availableFrom: null,
    availableTo: null,
    supportsSpiceLevel: true,
    spiceLevels: ['mild', 'medium', 'spicy'],
    gstRate: 5,
    category: {
      id: 'cat-1',
      name: 'Mains',
      isActive: true,
      availableFrom: null,
      availableTo: null,
    },
    variants: [
      {
        id: 'var-full',
        name: 'Full',
        priceDeltaPaise: 18000,
        absolutePricePaise: null,
        isAvailable: true,
      },
    ],
    addons: [
      {
        id: 'add-butter',
        groupName: 'Extras',
        name: 'Extra Butter',
        pricePaise: 3000,
        maxSelect: 1,
        isAvailable: true,
      },
      {
        id: 'add-cream',
        groupName: 'Extras',
        name: 'Extra Cream',
        pricePaise: 4000,
        maxSelect: 1,
        isAvailable: true,
      },
    ],
  };

  beforeEach(() => {
    realtime = new RealtimeService();
    prismaMock = {
      order: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(async ({ data }) => ({
          id: 'order-1',
          ...data,
          rejectionReason: null,
          items: data.items.create.map((i: Record<string, unknown>, idx: number) => ({
            id: `oi-${idx}`,
            isVoided: false,
            voidReason: null,
            ...i,
          })),
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
        update: jest.fn(),
      },
      restaurant: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'rest-1',
          name: 'Mogal Mangalam',
          isOpen: true,
          acceptingOrders: true,
          settings: { defaultGstRate: 5 },
        }),
      },
      menuItem: { findMany: jest.fn().mockResolvedValue([sampleMenuItem]) },
      table: { findUnique: jest.fn().mockResolvedValue({ number: 'T1' }) },
      tableSession: { update: jest.fn() },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    const restaurantsService = new RestaurantsService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      { upload: jest.fn(), delete: jest.fn() },
    );

    service = new OrdersService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
      realtime,
      restaurantsService,
    );
  });

  afterEach(() => {
    realtime.onModuleDestroy();
  });

  it('computes unitPricePaise and lineTotalPaise strictly on the server', async () => {
    // 320 + 180 (variant) + 30 (addon) = 530 * 2 = 1060 INR (106000 paise)
    const order = await service.placeCustomerOrder(
      baseSession,
      {
        items: [
          {
            menuItemId: 'item-1',
            variantId: 'var-full',
            addonIds: ['add-butter'],
            quantity: 2,
            spiceLevel: 'MEDIUM',
          },
        ],
      },
      'idem-key-1',
    );

    expect(order.subtotal).toBe(1060);
    expect(order.subtotalPaise).toBe(106000);
    expect(order.items[0].itemName).toBe('Butter Chicken');
    expect(order.items[0].variantName).toBe('Full');
    expect(order.items[0].addonNames).toEqual(['Extra Butter']);
    expect(order.items[0].spiceLevel).toBe('medium');

    const staffEvents = realtime.pollStaff('rest-1', '0').events;
    expect(staffEvents[0].type).toBe('order.placed');
    expect(staffEvents[0].data.alertSound).toBe(true);
  });

  it('returns existing order on idempotency replay without calling create again', async () => {
    prismaMock.order.findFirst.mockResolvedValueOnce({
      id: 'order-existing',
      restaurantId: 'rest-1',
      sessionId: 'sess-1',
      roundNumber: 1,
      status: OrderStatus.placed,
      placedBy: OrderPlacedBy.customer,
      placedByStaffId: null,
      acceptedByStaffId: null,
      notes: null,
      rejectionReason: null,
      subtotalPaise: 53000,
      items: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const replay = await service.placeCustomerOrder(
      baseSession,
      { items: [{ menuItemId: 'item-1', quantity: 1 }] },
      'idem-dup',
    );

    expect(replay.id).toBe('order-existing');
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it('rejects out-of-stock items and addon maxSelect violations', async () => {
    prismaMock.menuItem.findMany.mockResolvedValueOnce([
      { ...sampleMenuItem, isAvailable: false },
    ]);

    await expect(
      service.placeCustomerOrder(
        baseSession,
        { items: [{ menuItemId: 'item-1', quantity: 1 }] },
        'k1',
      ),
    ).rejects.toThrow(BadRequestException);

    // maxSelect: 1 on Extras group
    await expect(
      service.placeCustomerOrder(
        baseSession,
        {
          items: [
            {
              menuItemId: 'item-1',
              quantity: 1,
              addonIds: ['add-butter', 'add-cream'],
            },
          ],
        },
        'k2',
      ),
    ).rejects.toThrow(/maxSelect/);
  });

  it('activates pending session when staff accepts the first order', async () => {
    prismaMock.order.findFirst.mockResolvedValue({
      id: 'order-1',
      restaurantId: 'rest-1',
      sessionId: 'sess-1',
      roundNumber: 1,
      status: OrderStatus.placed,
      placedBy: OrderPlacedBy.customer,
      placedByStaffId: null,
      acceptedByStaffId: null,
      notes: null,
      rejectionReason: null,
      subtotalPaise: 32000,
      items: [],
      session: baseSession,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prismaMock.order.update.mockResolvedValue({
      id: 'order-1',
      restaurantId: 'rest-1',
      sessionId: 'sess-1',
      roundNumber: 1,
      status: OrderStatus.accepted,
      placedBy: OrderPlacedBy.customer,
      placedByStaffId: null,
      acceptedByStaffId: 'staff-1',
      notes: null,
      rejectionReason: null,
      subtotalPaise: 32000,
      items: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await service.acceptOrder('rest-1', 'staff-1', 'order-1');

    expect(prismaMock.tableSession.update).toHaveBeenCalledWith({
      where: { id: 'sess-1' },
      data: { status: TableSessionStatus.active },
    });
  });

  it('omits pricing fields when includePricing is false (kitchen view)', async () => {
    prismaMock.order.findMany.mockResolvedValue([
      {
        id: 'order-k1',
        restaurantId: 'rest-1',
        sessionId: 'sess-1',
        roundNumber: 1,
        status: OrderStatus.placed,
        placedBy: OrderPlacedBy.customer,
        placedByStaffId: null,
        acceptedByStaffId: null,
        notes: null,
        rejectionReason: null,
        subtotalPaise: 32000,
        items: [
          {
            id: 'oi-1',
            menuItemId: 'item-1',
            itemName: 'Butter Chicken',
            variantName: 'Full',
            addonNames: ['Extra Butter'],
            unitPricePaise: 32000,
            quantity: 1,
            lineTotalPaise: 32000,
            gstRate: 5,
            spiceLevel: 'medium',
            notes: null,
            isVoided: false,
          },
        ],
        session: {
          tableId: 'table-1',
          primaryTable: { number: 'T1', name: 'Window' },
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const res = await service.listStaffOrders('rest-1', {}, false);
    expect(res).toHaveLength(1);
    expect(res[0]).not.toHaveProperty('subtotal');
    expect(res[0]).not.toHaveProperty('subtotalPaise');
    expect(res[0].items[0]).not.toHaveProperty('unitPrice');
    expect(res[0].items[0]).not.toHaveProperty('lineTotal');
    expect(res[0].items[0].itemName).toBe('Butter Chicken');
  });

  it('allows 24x7 customer ordering regardless of timings unless admin pauses/closes', async () => {
    prismaMock.restaurant.findUniqueOrThrow.mockResolvedValue({
      id: 'rest-1',
      name: 'Mogal Mangalam',
      isOpen: true,
      acceptingOrders: true,
      settings: {
        defaultGstRate: 5,
        timings: { openTime: '11:00', closeTime: '23:00', daysOpen: [1] },
      },
    });

    const lateNight = new Date('2026-12-12T18:10:00Z'); // 23:40 IST Saturday
    const order = await service.placeCustomerOrder(
      baseSession,
      { items: [{ menuItemId: 'item-1', quantity: 1 }] },
      'idem-247',
      lateNight,
    );
    expect(order.id).toBe('order-1');

    prismaMock.restaurant.findUniqueOrThrow.mockResolvedValue({
      id: 'rest-1',
      name: 'Mogal Mangalam',
      isOpen: true,
      acceptingOrders: false,
      settings: { defaultGstRate: 5 },
    });

    await expect(
      service.placeCustomerOrder(
        baseSession,
        { items: [{ menuItemId: 'item-1', quantity: 1 }] },
        'idem-paused',
        lateNight,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
