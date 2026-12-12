import type { RedisService } from '../redis/redis.service';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  it('allows requests within limit and blocks once exceeded', async () => {
    let count = 0;
    const clientMock = {
      status: 'ready',
      connect: jest.fn(),
      eval: jest.fn(async () => {
        count += 1;
        return [count, 60];
      }),
    };
    const redisMock = {
      getClient: jest.fn().mockReturnValue(clientMock),
    } as unknown as RedisService;

    const service = new RateLimitService(redisMock);

    const first = await service.consume('order:sess-1', 2, 60);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = await service.consume('order:sess-1', 2, 60);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const third = await service.consume('order:sess-1', 2, 60);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it('fails open when Redis is unreachable', async () => {
    const clientMock = {
      status: 'ready',
      eval: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const redisMock = {
      getClient: jest.fn().mockReturnValue(clientMock),
    } as unknown as RedisService;

    const service = new RateLimitService(redisMock);
    const res = await service.consume('order:sess-1', 5, 60);
    expect(res.allowed).toBe(true);
  });
});
