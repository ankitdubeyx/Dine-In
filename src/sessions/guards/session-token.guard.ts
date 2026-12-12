import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TableSession, TableSessionStatus } from '@prisma/client';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { ALLOW_CLOSED_SESSION_KEY } from '../decorators/allow-closed-session.decorator';

@Injectable()
export class SessionTokenGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<Request & { tableSession?: TableSession }>();

    const sessionId = req.params?.id;
    if (!sessionId || typeof sessionId !== 'string') {
      throw new UnauthorizedException('Session ID is required');
    }

    const headerToken = req.headers['x-session-token'];
    const queryToken = req.query?.token;
    const rawToken =
      typeof headerToken === 'string'
        ? headerToken.trim()
        : typeof queryToken === 'string'
          ? queryToken.trim()
          : '';

    if (!rawToken) {
      throw new UnauthorizedException('Missing X-Session-Token');
    }

    const session = await this.prisma.tableSession.findUnique({
      where: { id: sessionId },
    });

    if (!session) {
      throw new NotFoundException('Table session not found');
    }

    if (!this.tokensMatch(session.sessionToken, rawToken)) {
      throw new UnauthorizedException('Invalid session token');
    }

    const allowClosed = this.reflector.getAllAndOverride<boolean>(
      ALLOW_CLOSED_SESSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!allowClosed && session.status === TableSessionStatus.closed) {
      throw new ForbiddenException(
        'This table session has closed; please scan the table QR again for a new visit',
      );
    }

    req.tableSession = session;
    return true;
  }

  private tokensMatch(expected: string, actual: string): boolean {
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(actual, 'utf8');
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }
}
