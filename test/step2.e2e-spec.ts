import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StaffRole, VegTag } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Step 2: Restaurant, Staff, Tables, QR, and Menu (e2e)', () => {
  let app: INestApplication;
  let ownerToken: string;
  let waiterToken: string;
  let kitchenToken: string;

  const restaurantId = '10000000-0000-0000-0000-000000000001';
  const restaurant = {
    id: restaurantId,
    name: 'Mogal Mangalam',
    slug: 'mogal-mangalam',
    address: '12 MG Road, Bengaluru',
    gstin: '29ABCDE1234F1Z5',
    fssaiNumber: '11223344556677',
    phone: '+919876543210',
    logoUrl: null as string | null,
    settings: { defaultGstRate: 5, pricesIncludeTax: false },
    isOpen: true,
    acceptingOrders: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const staffUsers = new Map<
    string,
    {
      id: string;
      restaurantId: string;
      name: string;
      email: string | null;
      phone: string | null;
      passwordHash: string;
      role: StaffRole;
      isActive: boolean;
      otpEnabled: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  const tables = new Map<
    string,
    {
      id: string;
      restaurantId: string;
      number: string;
      name: string | null;
      capacity: number;
      qrToken: string;
      isActive: boolean;
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  const categories = new Map<
    string,
    {
      id: string;
      restaurantId: string;
      name: string;
      description: string | null;
      sortOrder: number;
      isActive: boolean;
      availableFrom: string | null;
      availableTo: string | null;
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  const items = new Map<
    string,
    {
      id: string;
      restaurantId: string;
      categoryId: string;
      name: string;
      description: string | null;
      pricePaise: number;
      imageUrl: string | null;
      isVeg: boolean;
      vegTag: VegTag;
      supportsSpiceLevel: boolean;
      spiceLevels: string[];
      isAvailable: boolean;
      availableFrom: string | null;
      availableTo: string | null;
      sortOrder: number;
      gstRate: number | null;
      createdAt: Date;
      updatedAt: Date;
    }
  >();

  const prismaStub: Record<string, unknown> = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(prismaStub),
    ),
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
    },
    restaurant: {
      findUnique: jest.fn(async ({ where }: { where: { id?: string; slug?: string } }) => {
        if (where.id === restaurant.id || where.slug === restaurant.slug) {
          return restaurant;
        }
        return null;
      }),
      findUniqueOrThrow: jest.fn(async () => restaurant),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(restaurant, data);
        return restaurant;
      }),
    },
    staffUser: {
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const list = [...staffUsers.values()];
        if (where.email) {
          return list.filter((u) => u.email === where.email && u.isActive);
        }
        if (where.restaurantId) {
          return list.filter((u) => u.restaurantId === where.restaurantId);
        }
        return list;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        return staffUsers.get(where.id) ?? null;
      }),
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; restaurantId: string } }) => {
          const u = staffUsers.get(where.id);
          return u && u.restaurantId === where.restaurantId ? u : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          restaurantId: data.restaurantId as string,
          name: data.name as string,
          email: (data.email as string | null) ?? null,
          phone: (data.phone as string | null) ?? null,
          passwordHash: data.passwordHash as string,
          role: data.role as StaffRole,
          isActive: true,
          otpEnabled: false,
          lastLoginAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        staffUsers.set(id, rec);
        return rec;
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const existing = staffUsers.get(where.id);
          if (existing) Object.assign(existing, data);
          return existing;
        },
      ),
    },
    staffRefreshToken: {
      create: jest.fn().mockResolvedValue({ id: 'rt-1' }),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    table: {
      findMany: jest.fn(
        async ({ where }: { where: { restaurantId: string; isActive?: boolean } }) =>
          [...tables.values()].filter(
            (t) =>
              t.restaurantId === where.restaurantId &&
              (where.isActive === undefined || t.isActive === where.isActive),
          ),
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; restaurantId: string } }) => {
          const t = tables.get(where.id);
          return t && t.restaurantId === where.restaurantId ? t : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          restaurantId: data.restaurantId as string,
          number: data.number as string,
          name: (data.name as string | null) ?? null,
          capacity: (data.capacity as number) ?? 4,
          qrToken: data.qrToken as string,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        tables.set(id, rec);
        return rec;
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const t = tables.get(where.id);
          if (t) Object.assign(t, data);
          return t;
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        tables.delete(where.id);
      }),
    },
    category: {
      findMany: jest.fn(
        async ({
          where,
          include,
        }: {
          where: { restaurantId: string; isActive?: boolean };
          include?: { items?: { where?: { isAvailable?: boolean } } };
        }) => {
          return [...categories.values()]
            .filter(
              (c) =>
                c.restaurantId === where.restaurantId &&
                (where.isActive === undefined || c.isActive === where.isActive),
            )
            .map((c) => {
              if (!include?.items) return c;
              const catItems = [...items.values()]
                .filter(
                  (i) =>
                    i.categoryId === c.id &&
                    (include.items?.where?.isAvailable === undefined ||
                      i.isAvailable === include.items.where.isAvailable),
                )
                .map((i) => ({ ...i, variants: [], addons: [] }));
              return { ...c, items: catItems };
            });
        },
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; restaurantId: string } }) => {
          const c = categories.get(where.id);
          return c && c.restaurantId === where.restaurantId ? c : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          restaurantId: data.restaurantId as string,
          name: data.name as string,
          description: (data.description as string | null) ?? null,
          sortOrder: (data.sortOrder as number) ?? 0,
          isActive: (data.isActive as boolean) ?? true,
          availableFrom: (data.availableFrom as string | null) ?? null,
          availableTo: (data.availableTo as string | null) ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        categories.set(id, rec);
        return rec;
      }),
    },
    menuItem: {
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; restaurantId: string } }) => {
          const i = items.get(where.id);
          return i && i.restaurantId === where.restaurantId ? i : null;
        },
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = randomUUID();
        const rec = {
          id,
          restaurantId: data.restaurantId as string,
          categoryId: data.categoryId as string,
          name: data.name as string,
          description: (data.description as string | null) ?? null,
          pricePaise: data.pricePaise as number,
          imageUrl: null,
          isVeg: data.isVeg as boolean,
          vegTag: data.vegTag as VegTag,
          supportsSpiceLevel: (data.supportsSpiceLevel as boolean) ?? false,
          spiceLevels: (data.spiceLevels as string[]) ?? ['mild', 'medium'],
          isAvailable: (data.isAvailable as boolean) ?? true,
          availableFrom: (data.availableFrom as string | null) ?? null,
          availableTo: (data.availableTo as string | null) ?? null,
          sortOrder: (data.sortOrder as number) ?? 0,
          gstRate: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        items.set(id, rec);
        return { ...rec, variants: [], addons: [] };
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const i = items.get(where.id);
          if (i) Object.assign(i, data);
          return { ...i, variants: [], addons: [] };
        },
      ),
    },
  };

  const redisStub = { ping: jest.fn().mockResolvedValue(true) };

  beforeAll(async () => {
    const pw = new PasswordService();
    const hash = await pw.hash('Password123!');

    const ownerId = '20000000-0000-0000-0000-000000000001';
    const waiterId = '20000000-0000-0000-0000-000000000002';
    const kitchenId = '20000000-0000-0000-0000-000000000003';

    staffUsers.set(ownerId, {
      id: ownerId,
      restaurantId,
      name: 'Owner',
      email: 'owner@mogalmangalam.in',
      phone: '+919876543210',
      passwordHash: hash,
      role: StaffRole.owner,
      isActive: true,
      otpEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    staffUsers.set(waiterId, {
      id: waiterId,
      restaurantId,
      name: 'Waiter',
      email: 'waiter@mogalmangalam.in',
      phone: '+919876543211',
      passwordHash: hash,
      role: StaffRole.waiter,
      isActive: true,
      otpEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    staffUsers.set(kitchenId, {
      id: kitchenId,
      restaurantId,
      name: 'Chef',
      email: 'kitchen@mogalmangalam.in',
      phone: '+919876543212',
      passwordHash: hash,
      role: StaffRole.kitchen,
      isActive: true,
      otpEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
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
    waiterToken = await login('waiter@mogalmangalam.in');
    kitchenToken = await login('kitchen@mogalmangalam.in');
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('exposes public restaurant info and enforces RBAC on restaurant updates', async () => {
    const pub = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/info')
      .expect(200);
    expect(pub.body.fssaiNumber).toBe('11223344556677');

    await request(app.getHttpServer())
      .patch('/api/v1/restaurant/status')
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ acceptingOrders: false })
      .expect(403);

    const toggled = await request(app.getHttpServer())
      .patch('/api/v1/restaurant/status')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ acceptingOrders: false })
      .expect(200);
    expect(toggled.body.acceptingOrders).toBe(false);
  });

  it('allows owner to manage staff and prevents waiter access', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/staff')
      .set('Authorization', `Bearer ${waiterToken}`)
      .expect(403);

    const created = await request(app.getHttpServer())
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'New Manager',
        phone: '9876543299',
        password: 'Password123!',
        role: StaffRole.manager,
      })
      .expect(201);
    expect(created.body.phone).toBe('+919876543299');
  });

  it('creates tables, generates PNG/PDF QR codes and printable QR sheet', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${waiterToken}`)
      .send({ number: 'T1' })
      .expect(403);

    const t1 = await request(app.getHttpServer())
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ number: 'T1', name: 'Window', capacity: 4 })
      .expect(201);

    expect(t1.body.qrToken.length).toBeGreaterThanOrEqual(24);
    expect(t1.body.qrUrl).toContain('/r/mogal-mangalam/t/');

    const pngRes = await request(app.getHttpServer())
      .get(`/api/v1/tables/${t1.body.id}/qr?format=png`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .expect(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect(pngRes.body.subarray(0, 4)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    );

    const pdfRes = await request(app.getHttpServer())
      .get(`/api/v1/tables/${t1.body.id}/qr?format=pdf`)
      .set('Authorization', `Bearer ${waiterToken}`)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const sheetRes = await request(app.getHttpServer())
      .get('/api/v1/tables/qr-sheet')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(sheetRes.headers['content-type']).toContain('application/pdf');
    expect(sheetRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('manages menu categories/items and reflects kitchen out-of-stock toggle immediately on public menu', async () => {
    const cat = await request(app.getHttpServer())
      .post('/api/v1/menu/categories')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Starters', sortOrder: 1 })
      .expect(201);

    const item = await request(app.getHttpServer())
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        categoryId: cat.body.id,
        name: 'Masala Papad',
        price: 65,
        vegTag: VegTag.veg,
      })
      .expect(201);

    const menuBefore = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/menu')
      .expect(200);
    expect(menuBefore.body.categories).toHaveLength(1);
    expect(menuBefore.body.categories[0].items[0].name).toBe('Masala Papad');

    // Kitchen toggles out-of-stock
    await request(app.getHttpServer())
      .patch(`/api/v1/menu/items/${item.body.id}/availability`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ isAvailable: false })
      .expect(200);

    const menuAfter = await request(app.getHttpServer())
      .get('/api/v1/r/mogal-mangalam/menu')
      .expect(200);
    expect(menuAfter.body.categories).toHaveLength(0);
  });
});
