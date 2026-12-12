import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const createRes = () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    return { res: { status } as unknown as Response, status, json };
  };

  it('returns 200 ok when PostgreSQL and Redis are healthy', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const redis = { ping: jest.fn().mockResolvedValue(true) };
    const controller = new HealthController(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
    );

    const { res, status, json } = createRes();
    await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'ok',
        checks: { database: 'up', redis: 'up' },
      }),
    );
  });

  it('returns 503 degraded when Redis or PostgreSQL is down', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValue(new Error('conn refused')) };
    const redis = { ping: jest.fn().mockResolvedValue(true) };
    const controller = new HealthController(
      prisma as unknown as PrismaService,
      redis as unknown as RedisService,
    );

    const { res, status, json } = createRes();
    await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'degraded',
        checks: { database: 'down', redis: 'up' },
      }),
    );
  });
});
