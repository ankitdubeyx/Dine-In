import { SetMetadata } from '@nestjs/common';

export const ALLOW_CLOSED_SESSION_KEY = 'allowClosedSession';
export const AllowClosedSession = () =>
  SetMetadata(ALLOW_CLOSED_SESSION_KEY, true);
