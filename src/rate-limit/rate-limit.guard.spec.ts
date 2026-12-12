import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from './rate-limit.guard';
import type { RateLimitService } from './rate-limit.service';

function makeContext(ip: string, sessionId?: string) {
  const headers: Record<string, string> = {};
  const ctx = {
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({
        ip,
        headers: {},
        params: sessionId ? { id: sessionId } : {},
      }),
      getResponse: () => ({
        setHeader: (k: string, v: string) => {
          headers[k] = v;
        },
      }),
    }),
  } as unknown as ExecutionContext;
  return { ctx, headers };
}

describe('RateLimitGuard', () => {
  it('enforces both IP and session buckets and sets headers', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue({
        keyPrefix: 'order_place',
        limit: 2,
        ipLimit: 5,
        windowSeconds: 60,
        scope: 'ip_and_session',
      }),
    } as unknown as Reflector;

    const counts = new Map<string, number>();
    const rateLimitService = {
      consume: jest.fn(async (key: string, limit: number) => {
        const next = (counts.get(key) ?? 0) + 1;
        counts.set(key, next);
        return {
          allowed: next <= limit,
          limit,
          remaining: Math.max(0, limit - next),
          resetSeconds: 60,
        };
      }),
    } as unknown as RateLimitService;

    const guard = new RateLimitGuard(reflector, rateLimitService);

    const req1 = makeContext('1.2.3.4', 'sess-1');
    await expect(guard.canActivate(req1.ctx)).resolves.toBe(true);
    expect(req1.headers['X-RateLimit-Remaining']).toBe('1');

    const req2 = makeContext('1.2.3.4', 'sess-1');
    await expect(guard.canActivate(req2.ctx)).resolves.toBe(true);
    expect(req2.headers['X-RateLimit-Remaining']).toBe('0');

    // 3rd request on same session exceeds limit=2
    const req3 = makeContext('1.2.3.4', 'sess-1');
    await expect(guard.canActivate(req3.ctx)).rejects.toThrow(HttpException);
    try {
      await guard.canActivate(makeContext('1.2.3.4', 'sess-1').ctx);
    } catch (err) {
      expect((err as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  });
});
