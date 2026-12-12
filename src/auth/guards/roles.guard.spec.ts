import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '@prisma/client';
import { RolesGuard } from './roles.guard';

function mockContext(user?: { role: StaffRole }): ExecutionContext {
  return {
    getHandler: () => jest.fn(),
    getClass: () => jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: jest.Mocked<Reflector>;
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = {
      getAllAndOverride: jest.fn(),
    } as unknown as jest.Mocked<Reflector>;
    guard = new RolesGuard(reflector);
  });

  it('allows access when no roles metadata is defined', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(mockContext({ role: StaffRole.waiter }))).toBe(true);
  });

  it('allows access when user holds a required role', () => {
    reflector.getAllAndOverride.mockReturnValue([
      StaffRole.owner,
      StaffRole.manager,
    ]);
    expect(guard.canActivate(mockContext({ role: StaffRole.manager }))).toBe(true);
  });

  it('throws ForbiddenException when user lacks required role', () => {
    reflector.getAllAndOverride.mockReturnValue([StaffRole.owner]);
    expect(() =>
      guard.canActivate(mockContext({ role: StaffRole.kitchen })),
    ).toThrow(ForbiddenException);
  });

  it('throws ForbiddenException when user is missing from request', () => {
    reflector.getAllAndOverride.mockReturnValue([StaffRole.waiter]);
    expect(() => guard.canActivate(mockContext(undefined))).toThrow(
      ForbiddenException,
    );
  });
});
