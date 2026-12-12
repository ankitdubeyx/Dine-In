import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedStaff } from '../interfaces/jwt-payload.interface';

export const CurrentStaff = createParamDecorator(
  (
    data: keyof AuthenticatedStaff | undefined,
    ctx: ExecutionContext,
  ): AuthenticatedStaff | AuthenticatedStaff[keyof AuthenticatedStaff] => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedStaff }>();
    const user = request.user;
    return data ? user[data] : user;
  },
);
