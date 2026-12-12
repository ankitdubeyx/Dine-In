import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import {
  RATE_LIMIT_KEY,
  type RateLimitOptions,
} from './rate-limit.decorator';
import { RateLimitService } from './rate-limit.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimitService: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const ip = this.extractIp(req);
    const sessionId = req.params?.id;

    const checks: Array<{ key: string; limit: number }> = [];

    if (options.scope === 'ip' || options.scope === 'ip_and_session') {
      checks.push({
        key: `${options.keyPrefix}:ip:${ip}`,
        limit: options.ipLimit ?? options.limit,
      });
    }

    if (
      (options.scope === 'session' || options.scope === 'ip_and_session') &&
      typeof sessionId === 'string' &&
      sessionId.length > 0
    ) {
      checks.push({
        key: `${options.keyPrefix}:sess:${sessionId}`,
        limit: options.limit,
      });
    }

    let mostRestrictive: {
      limit: number;
      remaining: number;
      resetSeconds: number;
    } | null = null;

    for (const check of checks) {
      const result = await this.rateLimitService.consume(
        check.key,
        check.limit,
        options.windowSeconds,
      );

      if (
        !mostRestrictive ||
        result.remaining < mostRestrictive.remaining
      ) {
        mostRestrictive = {
          limit: result.limit,
          remaining: result.remaining,
          resetSeconds: result.resetSeconds,
        };
      }

      if (!result.allowed) {
        this.setHeaders(res, result.limit, 0, result.resetSeconds);
        res.setHeader('Retry-After', String(result.resetSeconds));
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            message: 'Rate limit exceeded. Please try again shortly.',
            retryAfterSeconds: result.resetSeconds,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    if (mostRestrictive) {
      this.setHeaders(
        res,
        mostRestrictive.limit,
        mostRestrictive.remaining,
        mostRestrictive.resetSeconds,
      );
    }

    return true;
  }

  private extractIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  private setHeaders(
    res: Response,
    limit: number,
    remaining: number,
    resetSeconds: number,
  ): void {
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));
  }
}
