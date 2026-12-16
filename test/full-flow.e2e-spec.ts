import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BillStatus,
  OrderStatus,
  PaymentMethod,
  StaffRole,
  TableSessionStatus,
  VegTag,
  WhatsappMessageStatus,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Full Dine-In Flow + Rate Limiting Integration (e2e)', () => {
  let app: INestApplication;
  let ownerToken: string;
  let waiterToken: string;
  let kitchenToken: string;

  const restaurantId = '10000000-0000-4000-8000-000000000001';
  const tableId = '30000000-0000-4000-8000-000000000001';
  const catId = '40000000-0000-4000-8000-000000000001';
  const itemId = '50000000-0000-4000-8000-000000000001';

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
      serviceChargeEnabled: false,
      serviceChargePercent: 0,
      sessionOpenMode: 'first_scan_pending',
      rotateTokenOnClose: true,
      googleReviewUrl: 'https://g.page/r/mogal-mangalam/review',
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
    qrToken: 'qr-full-flow-token',
    isActive: true,
    currentSessionId: null as string | null,
  };

  const sessions = new Map<string, Record<string, unknown>>();
  const orders = new Map<string, Record<string, unknown>>();
  const bills = new Map<string, Record<string, unknown>>();
  const payments: Array<Record<string, unknown>> = [];
  const whatsappMessages = new Map<string, Record<string, unknown>>();
  const reviews = new Map<string, Record<string, unknown>>();
  let invoiceSeq = 0;

  const menuItem = {
    id: itemId,
    restaurantId,
    categoryId: catId,
    name: 'Paneer Tikka',
    description: 'Chargrilled cottage cheese',
    pricePaise: 30000,
    imageUrl: null,
    isVeg: true,
    vegTag: VegTag.veg,
    supportsSpiceLevel: true,
    spiceLevels: ['mild', 'medium', 'spicy'],
    isAvailable: true,
    availableFrom: null,
    availableTo: null,
    sortOrder: 1,
    gstRate: 5,
    category: {
      id: catId,
      restaurantId,
      name: 'Starters',
      description: null,
      sortOrder: 1,
      isActive: true,
      availableFrom: null,
      availableTo: null,
    },
    variants: [],
    addons: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const rateCounts = new Map<string, number>();
  const redisClientStub = {
    status: 'ready',
    connect: jest.fn(),
    eval: jest.fn(async (_lua: string, _numKeys: number, key: string) => {
      const next = (rateCounts.get(key) ?? 0) + 1;
      rateCounts.set(key, next);
      return [next, 60];
    }),
  };
  const redisStub = {
    ping: jest.fn().mockResolvedValue(true),
    getClient: jest.fn().mockReturnValue(redisClientStub),
  };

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
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    restaurant: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; slug?: string } }) =>
        where.id === restaurantId || where.slug === 'mogal-mangalam'
          ? restaurant
          : null,
      ),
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
    category: {
      findMany: jest.fn(async () => [
        { ...menuItem.category, items: [menuItem] },
      ]),
    },
    menuItem: { findMany: jest.fn(async () => [menuItem]) },
    table: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
        where.qrToken === table.qrToken ? { ...table } : null,
      ),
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
      updateMany: jest.fn(async ({ data }) => {
        Object.assign(table, data);
        return { count: 1 };
      }),
    },
    tableSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        sessions.get(where.id) ?? null,
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        return {
          ...s,
          attachedTables: table.currentSessionId === s.id ? [table] : [],
          orders: [...orders.values()].filter((o) => o.sessionId === s.id),
        };
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          customerPhone: null,
          whatsappConsent: false,
          whatsappConsentAt: null,
          phoneDeletedAt: null,
          openedAt: new Date(),
          closedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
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
        return { ...o, session: sessions.get(o.sessionId as string) };
      }),
      findMany: jest.fn(async ({ where }: { where: { sessionId: string } }) =>
        [...orders.values()].filter((o) => o.sessionId === where.sessionId),
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const itemsCreate = (data.items as { create: Record<string, unknown>[] }).create;
        const rec = {
          id,
          ...data,
          items: itemsCreate.map((i) => ({
            id: randomUUID(),
            orderId: id,
            isVoided: false,
            voidReason: null,
            ...i,
          })),
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        orders.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const o = orders.get(where.id);
        if (o) Object.assign(o, data);
        return o;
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
              orders: [...orders.values()].filter(
                (o) => o.sessionId === sess.id,
              ),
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
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          invoiceNumber: null,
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
        if (b) Object.assign(b, data);
        return b;
      }),
    },
    payment: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = { id: randomUUID(), ...data };
        payments.push(rec);
        return rec;
      }),
    },
    whatsappMessage: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          providerMessageId: null,
          sentAt: null,
          error: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        whatsappMessages.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const m = whatsappMessages.get(where.id);
        if (m) Object.assign(m, data);
        return m;
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    review: {
      findUnique: jest.fn(async ({ where }: { where: { sessionId: string } }) =>
        [...reviews.values()].find((r) => r.sessionId === where.sessionId) ??
        null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        reviews.set(id, rec);
        return rec;
      }),
    },
  };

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
    staffUsers.set('kitchen-1', {
      id: 'kitchen-1',
      restaurantId,
      name: 'Chef',
      email: 'kitchen@mogalmangalam.in',
      phone: null,
      passwordHash: hash,
      role: StaffRole.kitchen,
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

    app = moduleRef.createNestApplication({ rawBody: true });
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

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: email, password: 'Password123!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    ownerToken = await login('owner@mogalmangalam.in');
    waiterToken = await login('waiter@mogalmangalam.in');
    kitchenToken = await login('kitchen@mogalmangalam.in');
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('executes complete dine-in journey + enforces Redis rate limit (429)', async () => {
    // 1. Scan QR & browse menu
    const scan = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/t/qr-full-flow-token')
      .expect(200);
    const sessionId = scan.body.session.id as string;
    const sessionToken = scan.body.session.sessionToken as string;

    const menu = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/menu')
      .expect(200);
    expect(menu.body.categories[0].items[0].name).toBe('Paneer Tikka');

    // 2. Place order -> accept -> prepare -> serve
    const order = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .set('Idempotency-Key', 'full-flow-ord-1')
      .send({ items: [{ menuItemId: itemId, quantity: 2, spiceLevel: 'spicy' }] })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/accept`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${order.body.id}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: OrderStatus.preparing })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${order.body.id}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: OrderStatus.served })
      .expect(200);

    // 3. Request bill & send to WhatsApp (before payment)
    const billRes = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/request-bill`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(billRes.body.total).toBe(630);

    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/phone`)
      .set('X-Session-Token', sessionToken)
      .send({ phone: '9876543210', whatsappConsent: true })
      .expect(200);

    const wa1 = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/send-bill-whatsapp`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(wa1.body.status).toBe(WhatsappMessageStatus.sent);
    expect(wa1.headers['x-ratelimit-limit']).toBe('3');

    // 4. Mark paid at counter -> sequential FY invoice number
    const paid = await request(app.getHttpServer())
      .post(`/api/v1/bills/${billRes.body.id}/mark-paid`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ method: PaymentMethod.upi, reference: 'UPI/112233' })
      .expect(200);
    expect(paid.body.status).toBe(BillStatus.paid);
    expect(paid.body.invoiceNumber).toMatch(/^\d{4}-\d{2}\/0001$/);

    // 5. Close session & rotate QR token
    const oldQr = table.qrToken;
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(200);
    expect(table.qrToken).not.toBe(oldQr);
    expect(sessions.get(sessionId)?.status).toBe(TableSessionStatus.closed);

    // 6. Verified review still allowed after close via @AllowClosedSession()
    const review = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/review`)
      .set('X-Session-Token', sessionToken)
      .send({ rating: 5, comment: 'Fantastic Paneer Tikka!' })
      .expect(201);
    expect(review.body.googleReviewUrl).toBe(
      'https://g.page/r/mogal-mangalam/review',
    );

    // 7. Rate limit enforcement (wa_send limit = 3 per session/300s) -> 4th attempt returns 429
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/send-bill-whatsapp`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/send-bill-whatsapp`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    const rateLimited = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/send-bill-whatsapp`)
      .set('X-Session-Token', sessionToken)
      .expect(429);
    expect(rateLimited.headers['retry-after']).toBeDefined();
  });
});
