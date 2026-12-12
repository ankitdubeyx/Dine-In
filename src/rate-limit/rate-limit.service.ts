import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

const FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(private readonly redis: RedisService) {}

  async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitCheckResult> {
    try {
      const client = this.redis.getClient();
      if (client.status === 'wait') {
        await client.connect();
      }

      const raw = (await client.eval(
        FIXED_WINDOW_LUA,
        1,
        `rl:${key}`,
        String(windowSeconds),
      )) as [number, number];

      const current = Number(raw[0]);
      const ttl = Math.max(1, Number(raw[1]));
      const allowed = current <= limit;

      return {
        allowed,
        limit,
        remaining: Math.max(0, limit - current),
        resetSeconds: ttl,
      };
    } catch (err) {
      this.logger.warn(
        `Rate limiter failed open for key '${key}': ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        allowed: true,
        limit,
        remaining: limit,
        resetSeconds: windowSeconds,
      };
    }
  }
}
