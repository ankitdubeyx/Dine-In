import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  OrderStatus,
  PaymentMethod,
  ReviewStatus,
  StaffRole,
  TableSessionStatus,
  VegTag,
  WhatsappMessageStatus,
} from '@prisma/client';
import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Step 5: WhatsApp, Verified Reviews, Reports & DPDP Privacy (e2e)', () => {
  let app: INestApplication;
  let ownerToken: string;

  const restaurantId = '10000000-0000-4000-8000-000000000001';
  const tableId = '30000000-0000-4000-8000-000000000001';
  const itemId = '50000000-0000-4000-8000-000000000001';

  const restaurant = {
    id: restaurantId,
    name: 'Mogal Mangalam',
    slug: 'mogal-mangalam',
    address: '12 MG Road',
    gstin: '29ABCDE1234F1Z5',
    fssaiNumber: '11223344556677',
    phone: '+919876543210',
    logoUrl: null,
    settings: {
      defaultGstRate: 5,
      pricesIncludeTax: false,
      googleReviewUrl: 'https://g.page/r/mogal-mangalam/review',
      dpdp: { retentionDays: 90 },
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
    qrToken: 'qr-step5-token',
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
    categoryId: 'cat-1',
    name: 'Paneer Butter Masala',
    pricePaise: 32000,
    isAvailable: true,
    availableFrom: null,
    availableTo: null,
    supportsSpiceLevel: false,
    spiceLevels: [],
    gstRate: 5,
    vegTag: VegTag.veg,
    category: {
      id: 'cat-1',
      name: 'Mains',
      isActive: true,
      availableFrom: null,
      availableTo: null,
    },
    variants: [],
    addons: [],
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
      findUnique: jest.fn(async ({ where }: { where: { id?: string; slug?: string } }) => {
        if (where.id === restaurantId || where.slug === 'mogal-mangalam') {
          return restaurant;
        }
        return null;
      }),
      findUniqueOrThrow: jest.fn(async () => restaurant),
      findMany: jest.fn(async () => [restaurant]),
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
    },
    tableSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        sessions.get(where.id) ?? null,
      ),
      findMany: jest.fn(async () => []),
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
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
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
      findMany: jest.fn(async () =>
        [...bills.values()].map((b) => ({
          ...b,
          payments: payments.filter((p) => p.billId === b.id),
          session: {
            primaryTable: table,
            orders: [...orders.values()].filter(
              (o) => o.sessionId === b.sessionId,
            ),
          },
        })),
      ),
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
      updateMany: jest.fn(async ({ where, data }) => {
        let count = 0;
        for (const m of whatsappMessages.values()) {
          if (
            (!where.providerMessageId ||
              m.providerMessageId === where.providerMessageId) &&
            (!where.billId || m.billId === where.billId)
          ) {
            Object.assign(m, data);
            count += 1;
          }
        }
        return { count };
      }),
    },
    review: {
      findUnique: jest.fn(async ({ where }: { where: { sessionId: string } }) =>
        [...reviews.values()].find((r) => r.sessionId === where.sessionId) ??
        null,
      ),
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
        reviews.get(where.id) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where?: { status?: ReviewStatus } }) =>
        [...reviews.values()]
          .filter((r) => !where?.status || r.status === where.status)
          .map((r) => ({
            ...r,
            session: { tableId, primaryTable: table },
          })),
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          ownerReply: null,
          repliedAt: null,
          repliedByStaffId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        reviews.set(id, rec);
        return rec;
      }),
      update: jest.fn(async ({ where, data }) => {
        const r = reviews.get(where.id);
        if (r) Object.assign(r, data);
        return r;
      }),
    },
  };

  const redisStub = { ping: jest.fn().mockResolvedValue(true) };

  beforeAll(async () => {
    process.env.WHATSAPP_META_WEBHOOK_VERIFY_TOKEN = 'verify-me-123';
    process.env.WHATSAPP_META_APP_SECRET = 'meta-app-secret-123';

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

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner@mogalmangalam.in', password: 'Password123!' })
      .expect(200);
    ownerToken = loginRes.body.accessToken as string;
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('runs phone consent -> pre-payment WhatsApp bill -> webhook -> pay -> review -> reports -> DPDP erasure', async () => {
    const scan = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/t/qr-step5-token')
      .expect(200);
    const sessionId = scan.body.session.id as string;
    const sessionToken = scan.body.session.sessionToken as string;

    // Order & accept
    const order = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .set('Idempotency-Key', 'step5-ord-1')
      .send({ items: [{ menuItemId: itemId, quantity: 1 }] })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/accept`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Request bill (unpaid yet)
    const billRes = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/request-bill`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    const billId = billRes.body.id as string;

    // Submit phone + DPDP consent
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/phone`)
      .set('X-Session-Token', sessionToken)
      .send({ phone: '9876543210', whatsappConsent: true })
      .expect(200);

    // Send bill to WhatsApp BEFORE payment (customer pays at the counter at the very end)
    const waRes = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/send-bill-whatsapp`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(waRes.body.status).toBe(WhatsappMessageStatus.sent);
    expect(waRes.body.waMeUrl).toContain('https://wa.me/919876543210');

    const storedWa = whatsappMessages.get(waRes.body.whatsappMessageId)!;

    // Meta webhook verification challenge & delivery update
    await request(app.getHttpServer())
      .get(
        '/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me-123&hub.challenge=998877',
      )
      .expect(200)
      .expect('998877');

    const webhookBody = {
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [
                  {
                    id: storedWa.providerMessageId,
                    status: 'delivered',
                  },
                ],
              },
            },
          ],
        },
      ],
    };
    const sig =
      'sha256=' +
      createHmac('sha256', 'meta-app-secret-123')
        .update(JSON.stringify(webhookBody))
        .digest('hex');

    const webhookRes = await request(app.getHttpServer())
      .post('/api/v1/webhooks/whatsapp')
      .set('X-Hub-Signature-256', sig)
      .send(webhookBody)
      .expect(200);
    expect(webhookRes.body.updatedCount).toBe(1);
    expect(storedWa.status).toBe(WhatsappMessageStatus.delivered);

    // Review blocked before payment
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/review`)
      .set('X-Session-Token', sessionToken)
      .send({ rating: 5 })
      .expect(400);

    // Pay at counter at the very end
    await request(app.getHttpServer())
      .post(`/api/v1/bills/${billId}/mark-paid`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ method: PaymentMethod.cash })
      .expect(200);

    // Verified review (even low 2-star rating receives Google review link!)
    const revRes = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/review`)
      .set('X-Session-Token', sessionToken)
      .send({
        rating: 2,
        comment: 'Food was good but took 25 mins',
        itemRatings: [{ menuItemId: itemId, rating: 4 }],
      })
      .expect(201);
    expect(revRes.body.googleReviewUrl).toBe(
      'https://g.page/r/mogal-mangalam/review',
    );

    // Owner replies & public reviews list shows reply
    await request(app.getHttpServer())
      .post(`/api/v1/reviews/${revRes.body.id}/reply`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reply: 'Sorry for the wait! Hope to serve you faster next time.' })
      .expect(200);

    const pubReviews = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/reviews')
      .expect(200);
    expect(pubReviews.body.averageRating).toBe(2);

    // Reports summary, top items, and CSV export
    const summary = await request(app.getHttpServer())
      .get('/api/v1/reports/summary?groupBy=day')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(summary.body.billsCount).toBe(1);
    expect(summary.body.paymentSplit.cash).toBe(336);

    const topItems = await request(app.getHttpServer())
      .get('/api/v1/reports/top-items')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(topItems.body[0].itemName).toBe('Paneer Butter Masala');

    const csv = await request(app.getHttpServer())
      .get('/api/v1/reports/export.csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(csv.text).toContain('Invoice Number');
    expect(csv.text).toContain('2026-27/0001');

    // DPDP Act 2023 phone deletion
    await request(app.getHttpServer())
      .delete(`/api/v1/sessions/${sessionId}/phone`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(sessions.get(sessionId)?.customerPhone).toBeNull();
    expect(storedWa.phone).toBe('REDACTED');
  });
});
