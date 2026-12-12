import { SetMetadata } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { ROLES_KEY } from '../constants';

export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);
