import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { PasswordService } from '../auth/password.service';
import type { PrismaService } from '../prisma/prisma.service';
import { StaffService } from './staff.service';

describe('StaffService', () => {
  let service: StaffService;
  let prismaMock: {
    staffUser: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    staffRefreshToken: { updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditMock: { log: jest.Mock };

  const ownerActor: AuthenticatedStaff = {
    id: 'owner-1',
    restaurantId: 'rest-1',
    role: StaffRole.owner,
    name: 'Owner',
    email: 'owner@spice.in',
    phone: '+919876543210',
  };

  const managerActor: AuthenticatedStaff = {
    ...ownerActor,
    id: 'mgr-1',
    role: StaffRole.manager,
    name: 'Manager',
  };

  beforeEach(() => {
    prismaMock = {
      staffUser: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      staffRefreshToken: { updateMany: jest.fn() },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };
    auditMock = { log: jest.fn() };
    service = new StaffService(
      prismaMock as unknown as PrismaService,
      new PasswordService(),
      auditMock as unknown as AuditService,
    );
  });

  it('prevents manager from creating an owner account', async () => {
    await expect(
      service.create(managerActor, {
        name: 'New Owner',
        email: 'o2@spice.in',
        password: 'Password123!',
        role: StaffRole.owner,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('requires at least email or phone when creating staff', async () => {
    await expect(
      service.create(ownerActor, {
        name: 'No Contact',
        password: 'Password123!',
        role: StaffRole.waiter,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents staff from deactivating their own account', async () => {
    prismaMock.staffUser.findFirst.mockResolvedValue({
      id: ownerActor.id,
      restaurantId: ownerActor.restaurantId,
      role: StaffRole.owner,
      email: ownerActor.email,
      phone: ownerActor.phone,
      isActive: true,
    });

    await expect(
      service.update(ownerActor, ownerActor.id, { isActive: false }),
    ).rejects.toThrow(BadRequestException);
  });

  it('revokes active refresh tokens when deactivating another staff user', async () => {
    prismaMock.staffUser.findFirst.mockResolvedValue({
      id: 'waiter-1',
      restaurantId: ownerActor.restaurantId,
      role: StaffRole.waiter,
      name: 'Waiter',
      email: 'w@spice.in',
      phone: null,
      isActive: true,
    });
    prismaMock.staffUser.update.mockResolvedValue({
      id: 'waiter-1',
      restaurantId: ownerActor.restaurantId,
      role: StaffRole.waiter,
      name: 'Waiter',
      email: 'w@spice.in',
      phone: null,
      isActive: false,
    });

    await service.update(ownerActor, 'waiter-1', { isActive: false });

    expect(prismaMock.staffRefreshToken.updateMany).toHaveBeenCalledWith({
      where: { staffUserId: 'waiter-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(auditMock.log).toHaveBeenCalledTimes(1);
  });
});
