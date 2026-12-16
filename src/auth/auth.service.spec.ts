import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { StaffRole } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';

describe('AuthService', () => {
  let authService: AuthService;
  let passwordService: PasswordService;
  let jwtService: JwtService;
  let prismaMock: {
    staffUser: { findMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
    staffRefreshToken: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let staffRecord: {
    id: string;
    restaurantId: string;
    name: string;
    email: string | null;
    phone: string | null;
    passwordHash: string;
    role: StaffRole;
    isActive: boolean;
    otpEnabled: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };

  beforeAll(async () => {
    passwordService = new PasswordService();
    const hash = await passwordService.hash('CorrectPass123!');
    staffRecord = {
      id: '11111111-1111-1111-1111-111111111111',
      restaurantId: '22222222-2222-2222-2222-222222222222',
      name: 'Aarav Sharma',
      email: 'owner@mogalmangalam.in',
      phone: '+919876543210',
      passwordHash: hash,
      role: StaffRole.owner,
      isActive: true,
      otpEnabled: false,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  });

  beforeEach(() => {
    jwtService = new JwtService();
    const configService = {
      get: jest.fn((key: string) => {
        const map: Record<string, string> = {
          JWT_ACCESS_SECRET: 'a'.repeat(32),
          JWT_REFRESH_SECRET: 'b'.repeat(32),
          JWT_ACCESS_EXPIRES_IN: '15m',
          JWT_REFRESH_EXPIRES_IN: '7d',
        };
        return map[key];
      }),
    } as unknown as ConfigService;

    prismaMock = {
      staffUser: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn().mockResolvedValue(staffRecord),
      },
      staffRefreshToken: {
        create: jest.fn().mockResolvedValue({ id: 'token-id-1' }),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(async (cb: (tx: typeof prismaMock) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };

    authService = new AuthService(
      prismaMock as unknown as PrismaService,
      jwtService,
      configService as never,
      passwordService,
    );
  });

  it('logs in via email and returns JWT access + refresh tokens', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([staffRecord]);

    const res = await authService.login({
      identifier: 'OWNER@mogalmangalam.in',
      password: 'CorrectPass123!',
    });

    expect(res.tokenType).toBe('Bearer');
    expect(res.expiresInSeconds).toBe(900);
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBeTruthy();
    expect(res.staff.role).toBe(StaffRole.owner);
    expect(prismaMock.staffRefreshToken.create).toHaveBeenCalledTimes(1);
  });

  it('logs in via 10-digit Indian phone number normalized to E.164', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([staffRecord]);

    await authService.login({
      identifier: '9876543210',
      password: 'CorrectPass123!',
    });

    expect(prismaMock.staffUser.findMany).toHaveBeenCalledWith({
      where: { isActive: true, phone: '+919876543210' },
    });
  });

  it('rejects wrong password with UnauthorizedException', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([staffRecord]);

    await expect(
      authService.login({
        identifier: 'owner@mogalmangalam.in',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('throws BadRequestException when multiple restaurants match without restaurantSlug', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([
      staffRecord,
      { ...staffRecord, restaurantId: '33333333-3333-3333-3333-333333333333' },
    ]);

    await expect(
      authService.login({
        identifier: 'owner@mogalmangalam.in',
        password: 'CorrectPass123!',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rotates valid refresh token and revokes the previous token', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([staffRecord]);
    const loginRes = await authService.login({
      identifier: 'owner@mogalmangalam.in',
      password: 'CorrectPass123!',
    });

    const tokenHash = createHash('sha256')
      .update(loginRes.refreshToken)
      .digest('hex');

    prismaMock.staffRefreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      staffUserId: staffRecord.id,
      tokenHash,
      familyId: 'fam-1',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      staffUser: staffRecord,
    });
    prismaMock.staffRefreshToken.create.mockResolvedValue({ id: 'rt-2' });

    const rotated = await authService.refresh(loginRes.refreshToken);

    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(loginRes.refreshToken);
    expect(prismaMock.staffRefreshToken.update).toHaveBeenCalledWith({
      where: { id: 'rt-1' },
      data: expect.objectContaining({
        replacedByTokenId: 'rt-2',
      }),
    });
  });

  it('detects refresh token reuse and revokes the entire token family', async () => {
    prismaMock.staffUser.findMany.mockResolvedValue([staffRecord]);
    const loginRes = await authService.login({
      identifier: 'owner@mogalmangalam.in',
      password: 'CorrectPass123!',
    });

    prismaMock.staffRefreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      staffUserId: staffRecord.id,
      tokenHash: 'hash',
      familyId: 'fam-compromised',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(Date.now() - 10_000),
      staffUser: staffRecord,
    });

    await expect(authService.refresh(loginRes.refreshToken)).rejects.toThrow(
      /reuse detected/i,
    );

    expect(prismaMock.staffRefreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-compromised', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('revokes token family on logout', async () => {
    prismaMock.staffRefreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      familyId: 'fam-1',
      revokedAt: null,
    });

    await authService.logout('some-refresh-token');

    expect(prismaMock.staffRefreshToken.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
