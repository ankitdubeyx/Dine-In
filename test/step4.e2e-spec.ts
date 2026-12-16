import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BillStatus,
  CouponType,
  OrderPlacedBy,
  OrderStatus,
  PaymentMethod,
  StaffRole,
  TableSessionStatus,
  VegTag,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { BillsService } from '../src/bills/bills.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Step 4: Billing, GST, Invoice Numbering, PDF, Payments & Audit (e2e)', () => {
  let app: INestApplication;
  let billsService: BillsService;
  let ownerToken: string;
  let managerToken: string;
  let waiterToken: string;

  const restaurantId = '10000000-0000-4000-8000-000000000001';
  const tableId = '30000000-0000-4000-8000-000000000001';
  const item1Id = '50000000-0000-4000-8000-000000000001';
  const item2Id = '50000000-0000-4000-8000-000000000002';

  const restaurant = {
    id: restaurantId,
    name: 'Mogal Mangalam',
    slug: 'mogal-mangalam',
    address: '12 MG Road, Bengaluru',
    gstin: '29ABCDE1234F1Z5',
    fssaiNumber: '11223344556677',
    phone: '+919876543210',
    logoUrl: null,
    settings: {
      defaultGstRate: 5,
      pricesIncludeTax: false,
      serviceChargeEnabled: true,
      serviceChargePercent: 5,
      sessionOpenMode: 'first_scan_pending',
    },
    isOpen: true,
    acceptingOrders: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const staffUsers = new Map<string, Record<string, unknown>>();
  const table = {
    id: tableId,
    restaurantId,
    number: 'T1',
    name: 'Window',
    capacity: 4,
    qrToken: 'qr-t1-token',
    isActive: true,
    currentSessionId: null as string | null,
  };

  const sessions = new Map<string, Record<string, unknown>>();
  const orders = new Map<string, Record<string, unknown>>();
  const orderItems = new Map<string, Record<string, unknown>>();
  const bills = new Map<string, Record<string, unknown>>();
  const payments: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  let invoiceSeq = 0;

  const menuItems = [
    {
      id: item1Id,
      restaurantId,
      categoryId: 'cat-1',
      name: 'Paneer Tikka',
      pricePaise: 30000,
      isAvailable: true,
      availableFrom: null,
      availableTo: null,
      supportsSpiceLevel: false,
      spiceLevels: [],
      gstRate: 5,
      vegTag: VegTag.veg,
      category: {
        id: 'cat-1',
        name: 'Starters',
        isActive: true,
        availableFrom: null,
        availableTo: null,
      },
      variants: [],
      addons: [],
    },
    {
      id: item2Id,
      restaurantId,
      categoryId: 'cat-1',
      name: 'Masala Soda',
      pricePaise: 10000,
      isAvailable: true,
      availableFrom: null,
      availableTo: null,
      supportsSpiceLevel: false,
      spiceLevels: [],
      gstRate: 5,
      vegTag: VegTag.veg,
      category: {
        id: 'cat-1',
        name: 'Starters',
        isActive: true,
        availableFrom: null,
        availableTo: null,
      },
      variants: [],
      addons: [],
    },
  ];

  const prismaStub: Record<string, unknown> = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('');
      if (sql.includes('INSERT INTO invoice_counters')) {
        invoiceSeq += 1;
        return [{ last_sequence: invoiceSeq }];
      }
      return [{ '?column?': 1 }];
    }),
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(prismaStub),
    ),
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = {
          id: randomUUID(),
          ...data,
          createdAt: new Date(),
        };
        auditLogs.push(rec);
        return rec;
      }),
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return [...auditLogs]
          .reverse()
          .filter((a) => !where.entity || a.entity === where.entity)
          .map((a) => {
            const actor = a.actorId
              ? staffUsers.get(a.actorId as string)
              : null;
            return {
              ...a,
              actor: actor
                ? { id: actor.id, name: actor.name, role: actor.role }
                : null,
            };
          });
      }),
    },
    restaurant: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; slug?: string } }) => {
        if (where.id === restaurantId || where.slug === 'mogal-mangalam') {
          return restaurant;
        }
        return null;
      }),
      findUniqueOrThrow: jest.fn(async () => restaurant),
    },
    staffUser: {
      findMany: jest.fn(async ({ where }: { where: { email?: string } }) =>
        [...staffUsers.values()].filter(
          (u) => u.email === where.email && u.isActive,
        ),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        staffUsers.get(where.id) ?? null,
      ),
      update: jest.fn(async ({ where, data }) => {
        const u = staffUsers.get(where.id);
        if (u) Object.assign(u, data);
        return u;
      }),
    },
    staffRefreshToken: { create: jest.fn().mockResolvedValue({ id: 'rt-1' }) },
    menuItem: { findMany: jest.fn(async () => menuItems) },
    table: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if (where.qrToken === table.qrToken) return { ...table };
        return null;
      }),
      findUnique: jest.fn(async () => ({
        ...table,
        currentSession: table.currentSessionId
          ? sessions.get(table.currentSessionId) ?? null
          : null,
      })),
      update: jest.fn(async ({ data }) => {
        Object.assign(table, data);
        return table;
      }),
    },
    tableSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        sessions.get(where.id) ?? null,
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        sessions.get(where.id) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          ...data,
          openedAt: new Date(),
          closedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        sessions.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const s = sessions.get(where.id);
        if (s) Object.assign(s, data);
        return s;
      }),
    },
    order: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const o = [...orders.values()].find(
          (x) =>
            (!where.id || x.id === where.id) &&
            (!where.sessionId || x.sessionId === where.sessionId) &&
            (!where.idempotencyKey || x.idempotencyKey === where.idempotencyKey),
        );
        if (!o) return null;
        return {
          ...o,
          items: [...orderItems.values()].filter((i) => i.orderId === o.id),
          session: sessions.get(o.sessionId as string),
        };
      }),
      findMany: jest.fn(async ({ where }: { where: { sessionId: string } }) => {
        return [...orders.values()]
          .filter((o) => o.sessionId === where.sessionId)
          .map((o) => ({
            ...o,
            items: [...orderItems.values()].filter((i) => i.orderId === o.id),
          }));
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rawItems = (data.items as { create: Record<string, unknown>[] }).create;
        const createdItems = rawItems.map((i) => {
          const itemIdUuid = randomUUID();
          const itemRec = {
            id: itemIdUuid,
            orderId: id,
            isVoided: false,
            voidReason: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...i,
          };
          orderItems.set(itemIdUuid, itemRec);
          return itemRec;
        });
        const rec = {
          id,
          ...data,
          rejectionReason: null,
          items: createdItems,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orders.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const o = orders.get(where.id);
        if (o) Object.assign(o, data);
        return {
          ...o,
          items: [...orderItems.values()].filter((i) => i.orderId === where.id),
        };
      }),
    },
    orderItem: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
        const oi = orderItems.get(where.id);
        if (!oi) return null;
        const o = orders.get(oi.orderId as string);
        return {
          ...oi,
          order: {
            ...o,
            items: [...orderItems.values()].filter((x) => x.orderId === oi.orderId),
          },
        };
      }),
      update: jest.fn(async ({ where, data }) => {
        const oi = orderItems.get(where.id);
        if (oi) Object.assign(oi, data);
        return oi;
      }),
    },
    bill: {
      findUnique: jest.fn(
        async ({ where }: { where: { id?: string; sessionId?: string } }) => {
          const b = where.id
            ? bills.get(where.id)
            : [...bills.values()].find((x) => x.sessionId === where.sessionId);
          if (!b) return null;
          const sess = sessions.get(b.sessionId as string)!;
          return {
            ...b,
            restaurant,
            payments: payments.filter((p) => p.billId === b.id),
            session: {
              ...sess,
              primaryTable: table,
              attachedTables: [table],
              orders: [...orders.values()]
                .filter((o) => o.sessionId === sess.id)
                .map((o) => ({
                  ...o,
                  items: [...orderItems.values()].filter(
                    (i) => i.orderId === o.id,
                  ),
                })),
            },
          };
        },
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
        const b = bills.get(where.id);
        if (!b) return null;
        return {
          ...b,
          payments: payments.filter((p) => p.billId === b.id),
          session: sessions.get(b.sessionId as string),
        };
      }),
      findMany: jest.fn(async () =>
        [...bills.values()].map((b) => ({
          ...b,
          payments: payments.filter((p) => p.billId === b.id),
          session: {
            tableId,
            status: sessions.get(b.sessionId as string)?.status,
            primaryTable: table,
          },
        })),
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          invoiceNumber: null,
          discountType: null,
          discountValue: null,
          discountReason: null,
          couponId: null,
          paidAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        bills.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const b = bills.get(where.id);
        if (b) Object.assign(b, data, { updatedAt: new Date() });
        return b;
      }),
    },
    payment: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = {
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        payments.push(rec);
        return rec;
      }),
    },
  };

  const redisStub = { ping: jest.fn().mockResolvedValue(true) };

  beforeAll(async () => {
    const pw = new PasswordService();
    const hash = await pw.hash('Password123!');

    staffUsers.set('owner-1', {
      id: 'owner-1',
      restaurantId,
      name: 'Owner',
      email: 'owner@mogalmangalam.in',
      phone: null,
      passwordHash: hash,
      role: StaffRole.owner,
      isActive: true,
      otpEnabled: false,
    });
    staffUsers.set('manager-1', {
      id: 'manager-1',
      restaurantId,
      name: 'Manager',
      email: 'manager@mogalmangalam.in',
      phone: null,
      passwordHash: hash,
      role: StaffRole.manager,
      isActive: true,
      otpEnabled: false,
    });
    staffUsers.set('waiter-1', {
      id: 'waiter-1',
      restaurantId,
      name: 'Waiter',
      email: 'waiter@mogalmangalam.in',
      phone: null,
      passwordHash: hash,
      role: StaffRole.waiter,
      isActive: true,
      otpEnabled: false,
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaStub)
      .overrideProvider(RedisService)
      .useValue(redisStub)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    billsService = app.get(BillsService);

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: email, password: 'Password123!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    ownerToken = await login('owner@mogalmangalam.in');
    managerToken = await login('manager@mogalmangalam.in');
    waiterToken = await login('waiter@mogalmangalam.in');
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('runs order -> request-bill -> owner discount -> void item -> mark-paid -> FY invoice -> PDF -> audit logs', async () => {
    // Scan QR
    const scan = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/t/qr-t1-token')
      .expect(200);
    const sessionId = scan.body.session.id as string;
    const sessionToken = scan.body.session.sessionToken as string;

    // Place order: 1x Paneer Tikka (300) + 1x Masala Soda (100) = 400
    const order = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .set('Idempotency-Key', 'ord-step4-1')
      .send({
        items: [
          { menuItemId: item1Id, quantity: 1 },
          { menuItemId: item2Id, quantity: 1 },
        ],
      })
      .expect(201);

    const sodaOrderItemId = order.body.items[1].id as string;

    // Accept order
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/accept`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .expect(200);

    // Request bill
    const reqBill = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/request-bill`)
      .set('X-Session-Token', sessionToken)
      .expect(200);

    const billId = reqBill.body.id as string;
    expect(reqBill.body.status).toBe(BillStatus.requested);
    expect(reqBill.body.subtotal).toBe(400);

    // Manager CANNOT apply manual discount (owner-only!)
    await request(app.getHttpServer())
      .post(`/api/v1/bills/${billId}/discount`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ type: CouponType.percent, value: 10, reason: 'Try' })
      .expect(403);

    // Manager voids Masala Soda (100 INR) -> remaining 300 INR
    const afterVoid = await request(app.getHttpServer())
      .post(`/api/v1/bills/${billId}/void-item`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ orderItemId: sodaOrderItemId, reason: 'Out of soda' })
      .expect(200);
    expect(afterVoid.body.subtotal).toBe(300);

    // Owner applies 10% discount -> taxable 270, 5% SC = 13.50, 5% GST on 283.50 = 14.18 -> exact 297.68 -> rounds to 298 INR
    const afterDiscount = await request(app.getHttpServer())
      .post(`/api/v1/bills/${billId}/discount`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ type: CouponType.percent, value: 10, reason: 'Owner courtesy' })
      .expect(200);
    expect(afterDiscount.body.discount).toBe(30);
    expect(afterDiscount.body.total).toBe(298);

    // Waiter marks bill paid via UPI
    const paid = await request(app.getHttpServer())
      .post(`/api/v1/bills/${billId}/mark-paid`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ method: PaymentMethod.upi, reference: 'UPI/998877' })
      .expect(200);

    expect(paid.body.status).toBe(BillStatus.paid);
    expect(paid.body.invoiceNumber).toMatch(/^\d{4}-\d{2}\/0001$/);
    expect(paid.body.balanceDue).toBe(0);

    // Customer downloads paid Tax Invoice PDF
    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/sessions/${sessionId}/bill/pdf`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    // Signed expiring PDF URL works; tampered signature returns 403
    const signedUrl = billsService.buildSignedPdfUrl(billId);
    const parsedUrl = new URL(signedUrl);
    await request(app.getHttpServer())
      .get(`${parsedUrl.pathname}${parsedUrl.search}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`${parsedUrl.pathname}?expires=${parsedUrl.searchParams.get('expires')}&sig=tampered`)
      .expect(403);

    // Audit logs viewer shows void, discount, and mark_paid
    const audits = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?entity=bill')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const actions = audits.body.map((a: { action: string }) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'bill.item_void',
        'bill.discount_apply',
        'bill.mark_paid',
      ]),
    );
  });
});
