import { StaffRole } from '@prisma/client';

export type AuthMethod = 'password' | 'otp';

export interface StaffJwtPayload {
  sub: string;
  restaurantId: string;
  role: StaffRole;
  name: string;
  tokenType: 'access';
}

export interface StaffRefreshJwtPayload {
  sub: string;
  restaurantId: string;
  familyId: string;
  jti: string;
  tokenType: 'refresh';
}

export interface AuthenticatedStaff {
  id: string;
  restaurantId: string;
  role: StaffRole;
  name: string;
  email: string | null;
  phone: string | null;
}
