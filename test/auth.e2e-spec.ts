import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StaffRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordService } from '../src/auth/password.service';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { RedisService } from '../src/redis/redis.service';

describe('Auth & Health HTTP Flow (e2e)', () => {
  let app: INestApplication;

  const restaurantId = '10000000-0000-0000-0000-000000000001';
  const staffId = '20000000-0000-0000-0000-000000000001';

  const storedTokens = new Map<
    string,
    {
      id: string;
      staffUserId: string;
      tokenHash: string;
      familyId: string;
      expiresAt: Date;
      revokedAt: Date | null;
      replacedByTokenId: string | null;
    }
  >();

  let staffUser: {
    id: string;
    restaurantId: string;
    name: string;
    email: string;
    phone: string;
    passwordHash: string;
    role: StaffRole;
    isActive: boolean;
    otpEnabled: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };

  const prismaStub: {
    $connect: jest.Mock;
    $disconnect: jest.Mock;
    $queryRaw: jest.Mock;
    $transaction: jest.Mock;
    staffUser: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    staffRefreshToken: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
  } = {
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(prismaStub),
    ),
    staffUser: {
      findMany: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if (
          where.isActive === true &&
          (where.email === staffUser.email || where.phone === staffUser.phone)
        ) {
          return [staffUser];
        }
        return [];
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        if (where.id === staffUser.id) {
          return staffUser;
        }
        return null;
      }),
      update: jest.fn(async ({ data }: { data: { lastLoginAt?: Date } }) => {
        if (data.lastLoginAt) {
          staffUser.lastLoginAt = data.lastLoginAt;
        }
        return staffUser;
      }),
    },
    staffRefreshToken: {
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            staffUserId: string;
            tokenHash: string;
            familyId: string;
            expiresAt: Date;
          };
        }) => {
          const record = {
            id: randomUUID(),
            staffUserId: data.staffUserId,
            tokenHash: data.tokenHash,
            familyId: data.familyId,
            expiresAt: data.expiresAt,
            revokedAt: null,
            replacedByTokenId: null,
          };
          storedTokens.set(data.tokenHash, record);
          return record;
        },
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { tokenHash: string } }) => {
          const rec = storedTokens.get(where.tokenHash);
          if (!rec) return null;
          return { ...rec, staffUser };
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { revokedAt?: Date; replacedByTokenId?: string };
        }) => {
          for (const rec of storedTokens.values()) {
            if (rec.id === where.id) {
              if (data.revokedAt) rec.revokedAt = data.revokedAt;
              if (data.replacedByTokenId) {
                rec.replacedByTokenId = data.replacedByTokenId;
              }
              return rec;
            }
          }
          return null;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { familyId: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const rec of storedTokens.values()) {
            if (rec.familyId === where.familyId && rec.revokedAt === null) {
              rec.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        },
      ),
    },
  };

  const redisStub = {
    ping: jest.fn().mockResolvedValue(true),
  };

  beforeAll(async () => {
    (process.env as Record<string, string>).NODE_ENV = 'test';
    process.env.PORT = '3000';
    process.env.DATABASE_URL =
      'postgresql://postgres:postgres@localhost:5432/dine_in_qr';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-at-least-32-chars!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-at-least-32-chars!';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';

    const pw = new PasswordService();
    staffUser = {
      id: staffId,
      restaurantId,
      name: 'Priya Nair',
      email: 'manager@mogalmangalam.in',
      phone: '+919876543211',
      passwordHash: await pw.hash('ManagerPass123!'),
      role: StaffRole.manager,
      isActive: true,
      otpEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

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
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    storedTokens.clear();
  });

  it('GET /api/v1/health returns ok', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.checks).toEqual({ database: 'up', redis: 'up' });
  });

  it('rejects unauthenticated GET /api/v1/auth/me', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('rejects malformed login payload via ValidationPipe', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: 'manager@mogalmangalam.in', password: '123', extra: 1 })
      .expect(400);
  });

  it('executes login -> me -> refresh rotation -> reuse detection -> logout', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: '9876543211',
        password: 'ManagerPass123!',
      })
      .expect(200);

    const { accessToken, refreshToken, staff } = loginRes.body;
    expect(staff.role).toBe(StaffRole.manager);

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body.email).toBe('manager@mogalmangalam.in');

    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    const rotatedRefreshToken = refreshRes.body.refreshToken;
    expect(rotatedRefreshToken).not.toBe(refreshToken);

    // Replaying old refresh token revokes the entire family
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    // Even the rotated token is now revoked due to family revocation
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotatedRefreshToken })
      .expect(401);

    // Fresh login + logout
    const secondLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: 'manager@mogalmangalam.in',
        password: 'ManagerPass123!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .send({ refreshToken: secondLogin.body.refreshToken })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: secondLogin.body.refreshToken })
      .expect(401);
  });
});
