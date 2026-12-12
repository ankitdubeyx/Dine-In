import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { TableSession } from '@prisma/client';

export const CurrentSession = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): TableSession => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ tableSession: TableSession }>();
    return request.tableSession;
  },
);
