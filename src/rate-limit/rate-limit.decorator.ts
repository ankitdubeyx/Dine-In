import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rateLimitOptions';

export type RateLimitScope = 'ip' | 'session' | 'ip_and_session';

export interface RateLimitOptions {
  keyPrefix: string;
  limit: number;
  windowSeconds: number;
  scope: RateLimitScope;
  ipLimit?: number;
}

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);
