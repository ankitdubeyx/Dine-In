import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '@prisma/client';
import { ROLES_KEY } from '../constants';
import type { AuthenticatedStaff } from '../interfaces/jwt-payload.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<StaffRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = ctxUser(context);
    if (!request) {
      throw new ForbiddenException('Missing authenticated staff context');
    }

    if (!requiredRoles.includes(request.role)) {
      throw new ForbiddenException(
        `Role '${request.role}' does not have access to this resource`,
      );
    }

    return true;
  }
}

function ctxUser(context: ExecutionContext): AuthenticatedStaff | undefined {
  return context.switchToHttp().getRequest<{ user?: AuthenticatedStaff }>()
    .user;
}
