import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  OrderPlacedBy,
  OrderStatus,
  StaffRole,
  TableSessionStatus,
  VegTag,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Step 3: Sessions, Ordering, KOT, and Realtime (e2e)', () => {
  let app: INestApplication;
  let ownerToken: string;
  let kitchenToken: string;

  const restaurantId = '10000000-0000-4000-8000-000000000001';
  const table1Id = '30000000-0000-4000-8000-000000000001';
  const table2Id = '30000000-0000-4000-8000-000000000002';
  const catId = '40000000-0000-4000-8000-000000000001';
  const itemId = '50000000-0000-4000-8000-000000000001';

  const restaurant = {
    id: restaurantId,
    name: 'Mogal Mangalam',
    slug: 'mogal-mangalam',
    address: '12 MG Road',
    gstin: null,
    fssaiNumber: '11223344556677',
    phone: '+919876543210',
    logoUrl: null,
    settings: {
      defaultGstRate: 5,
      sessionOpenMode: 'first_scan_pending',
      rotateTokenOnClose: true,
    },
    isOpen: true,
    acceptingOrders: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const staffUsers = new Map<string, Record<string, unknown>>();
  const tables = new Map<string, Record<string, unknown>>([
    [
      table1Id,
      {
        id: table1Id,
        restaurantId,
        number: 'T1',
        name: 'Window',
        capacity: 4,
        qrToken: 'qr-t1-secret-token',
        isActive: true,
        currentSessionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    [
      table2Id,
      {
        id: table2Id,
        restaurantId,
        number: 'T2',
        name: 'Patio',
        capacity: 4,
        qrToken: 'qr-t2-secret-token',
        isActive: true,
        currentSessionId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  ]);

  const sessions = new Map<string, Record<string, unknown>>();
  const orders = new Map<string, Record<string, unknown>>();

  const category = {
    id: catId,
    restaurantId,
    name: 'Mains',
    isActive: true,
    availableFrom: null,
    availableTo: null,
  };

  const menuItem = {
    id: itemId,
    restaurantId,
    categoryId: catId,
    name: 'Dal Makhani',
    pricePaise: 26000,
    isAvailable: true,
    availableFrom: null,
    availableTo: null,
    supportsSpiceLevel: true,
    spiceLevels: ['mild', 'medium'],
    gstRate: 5,
    vegTag: VegTag.veg,
    category,
    variants: [],
    addons: [],
  };

  const prismaStub: Record<string, unknown> = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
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
    },
    staffUser: {
      findMany: jest.fn(async ({ where }: { where: { email?: string } }) => {
        return [...staffUsers.values()].filter(
          (u) => u.email === where.email && u.isActive,
        );
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        return staffUsers.get(where.id) ?? null;
      }),
      update: jest.fn(async ({ where, data }) => {
        const u = staffUsers.get(where.id);
        if (u) Object.assign(u, data);
        return u;
      }),
    },
    staffRefreshToken: { create: jest.fn().mockResolvedValue({ id: 'rt-1' }) },
    menuItem: {
      findMany: jest.fn(async () => [menuItem]),
    },
    table: {
      findMany: jest.fn(async () =>
        [...tables.values()].map((t) => ({
          ...t,
          currentSession: t.currentSessionId
            ? {
                ...(sessions.get(t.currentSessionId as string) ?? {}),
                orders: [...orders.values()].filter(
                  (o) => o.sessionId === t.currentSessionId,
                ),
              }
            : null,
        })),
      ),
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const match = [...tables.values()].find(
          (t) =>
            (!where.id || t.id === where.id) &&
            (!where.qrToken || t.qrToken === where.qrToken) &&
            (!where.restaurantId || t.restaurantId === where.restaurantId) &&
            (where.isActive === undefined || t.isActive === where.isActive),
        );
        if (!match) return null;
        return {
          ...match,
          currentSession: match.currentSessionId
            ? sessions.get(match.currentSessionId as string) ?? null
            : null,
        };
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const t = tables.get(where.id);
        if (!t) return null;
        return {
          ...t,
          currentSession: t.currentSessionId
            ? sessions.get(t.currentSessionId as string) ?? null
            : null,
        };
      }),
      update: jest.fn(async ({ where, data }) => {
        const t = tables.get(where.id);
        if (t) Object.assign(t, data);
        return t;
      }),
      updateMany: jest.fn(async ({ where, data }) => {
        for (const t of tables.values()) {
          if (t.currentSessionId === where.currentSessionId) {
            Object.assign(t, data);
          }
        }
        return { count: 1 };
      }),
    },
    tableSession: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        return sessions.get(where.id) ?? null;
      }),
      findFirst: jest.fn(async ({ where }: { where: { id: string; restaurantId: string } }) => {
        const s = sessions.get(where.id);
        if (!s || s.restaurantId !== where.restaurantId) return null;
        return {
          ...s,
          attachedTables: [...tables.values()].filter(
            (t) => t.currentSessionId === s.id,
          ),
          orders: [...orders.values()].filter((o) => o.sessionId === s.id),
        };
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          ...data,
          openedAt: new Date(),
          closedAt: null,
          customerPhone: null,
          whatsappConsent: false,
          whatsappConsentAt: null,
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
        const found = [...orders.values()].find(
          (o) =>
            (!where.id || o.id === where.id) &&
            (!where.restaurantId || o.restaurantId === where.restaurantId) &&
            (!where.sessionId || o.sessionId === where.sessionId) &&
            (!where.idempotencyKey || o.idempotencyKey === where.idempotencyKey),
        );
        if (!found) return null;
        const sess = sessions.get(found.sessionId as string);
        return {
          ...found,
          restaurant: { name: restaurant.name },
          session: sess
            ? {
                ...sess,
                primaryTable: tables.get(sess.tableId as string),
                attachedTables: [...tables.values()].filter(
                  (t) => t.currentSessionId === sess.id,
                ),
              }
            : null,
        };
      }),
      findMany: jest.fn(async ({ where }: { where: { sessionId?: string } }) => {
        return [...orders.values()].filter(
          (o) => !where.sessionId || o.sessionId === where.sessionId,
        );
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const itemsCreate = (data.items as { create: Record<string, unknown>[] }).create;
        const rec = {
          id,
          ...data,
          rejectionReason: null,
          items: itemsCreate.map((i, idx) => ({
            id: `oi-${id}-${idx}`,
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

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: email, password: 'Password123!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    ownerToken = await login('owner@mogalmangalam.in');
    kitchenToken = await login('kitchen@mogalmangalam.in');
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('runs scan -> idempotent order -> accept -> preparing -> served -> KOT -> move -> force close', async () => {
    // 1. Scan QR
    const scanRes = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/t/qr-t1-secret-token')
      .expect(200);

    const sessionId = scanRes.body.session.id as string;
    const sessionToken = scanRes.body.session.sessionToken as string;
    expect(scanRes.body.session.status).toBe(TableSessionStatus.pending);

    // 2. Customer places order with Idempotency-Key
    const orderRes1 = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .set('Idempotency-Key', 'client-req-1')
      .send({
        items: [{ menuItemId: itemId, quantity: 2, spiceLevel: 'medium' }],
      })
      .expect(201);

    expect(orderRes1.body.subtotal).toBe(520);
    expect(orderRes1.body.status).toBe(OrderStatus.placed);

    // Retry with same Idempotency-Key -> same order, no duplicate
    const orderResDup = await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .set('Idempotency-Key', 'client-req-1')
      .send({
        items: [{ menuItemId: itemId, quantity: 2, spiceLevel: 'medium' }],
      })
      .expect(201);
    expect(orderResDup.body.id).toBe(orderRes1.body.id);

    // 3. Kitchen sees alertSound in staff realtime poll
    const staffPoll = await request(app.getHttpServer())
      .get('/api/v1/realtime/staff/poll?afterEventId=0')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(200);
    const placedEvent = staffPoll.body.events.find(
      (e: { type: string }) => e.type === 'order.placed',
    );
    expect(placedEvent.data.alertSound).toBe(true);

    // 4. Kitchen accepts -> prepares -> serves
    await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderRes1.body.id}/accept`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderRes1.body.id}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: OrderStatus.preparing })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderRes1.body.id}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: OrderStatus.served })
      .expect(200);

    // 5. KOT plain-text receipt
    const kotRes = await request(app.getHttpServer())
      .get(`/api/v1/orders/${orderRes1.body.id}/kot`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .expect(200);
    expect(kotRes.text).toContain('2x Dal Makhani');

    // 6. Customer polls events
    const custPoll = await request(app.getHttpServer())
      .get(`/api/v1/sessions/${sessionId}/events/poll?afterEventId=0`)
      .set('X-Session-Token', sessionToken)
      .expect(200);
    expect(
      custPoll.body.events.some(
        (e: { type: string; data: { status?: string } }) =>
          e.type === 'order.status_changed' && e.data.status === 'served',
      ),
    ).toBe(true);

    // 7. Staff places manual round on behalf of customer
    const staffOrder = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        sessionId,
        items: [{ menuItemId: itemId, quantity: 1 }],
      })
      .expect(201);
    expect(staffOrder.body.placedBy).toBe(OrderPlacedBy.staff);
    expect(staffOrder.body.roundNumber).toBe(2);

    // 8. Move session T1 -> T2
    await request(app.getHttpServer())
      .post(`/api/v1/tables/${table1Id}/move-session`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetTableId: table2Id })
      .expect(200);

    // 9. Force close session & rotate T2 QR token
    await request(app.getHttpServer())
      .post(`/api/v1/sessions/${sessionId}/close`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ force: true })
      .expect(200);

    // Closed session token is now rejected
    await request(app.getHttpServer())
      .get(`/api/v1/sessions/${sessionId}/orders`)
      .set('X-Session-Token', sessionToken)
      .expect(403);
  });
});
