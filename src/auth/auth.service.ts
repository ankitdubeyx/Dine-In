import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { StaffRole, StaffUser } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { parseDurationToMs } from '../common/utils/duration.util';
import { normalizeIndianPhone } from '../common/utils/phone.util';
import type { EnvConfig } from '../config/env.schema';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthTokensResponseDto, StaffProfileDto } from './dto/auth-response.dto';
import type { LoginDto } from './dto/login.dto';
import type {
  StaffJwtPayload,
  StaffRefreshJwtPayload,
} from './interfaces/jwt-payload.interface';
import { PasswordService } from './password.service';

// Precomputed valid argon2id hash for constant-time rejection when user is not found
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHR2YWx1ZTEyMw$q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c';

export interface RequestMeta {
  userAgent?: string;
  ipAddress?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly passwordService: PasswordService,
  ) {}

  async login(
    dto: LoginDto,
    meta: RequestMeta = {},
  ): Promise<AuthTokensResponseDto> {
    const rawIdentifier = dto.identifier.trim();
    const isEmail = rawIdentifier.includes('@');
    const normalizedPhone = isEmail
      ? null
      : normalizeIndianPhone(rawIdentifier);

    if (!isEmail && !normalizedPhone) {
      await this.passwordService.verify(DUMMY_ARGON2_HASH, dto.password);
      throw new UnauthorizedException('Invalid credentials');
    }

    const candidates = await this.prisma.staffUser.findMany({
      where: {
        isActive: true,
        ...(isEmail
          ? { email: rawIdentifier.toLowerCase() }
          : { phone: normalizedPhone! }),
        ...(dto.restaurantSlug
          ? { restaurant: { slug: dto.restaurantSlug.trim().toLowerCase() } }
          : {}),
      },
    });

    if (candidates.length === 0) {
      await this.passwordService.verify(DUMMY_ARGON2_HASH, dto.password);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (candidates.length > 1) {
      throw new BadRequestException(
        'Multiple restaurants match this identifier; specify restaurantSlug',
      );
    }

    const staff = candidates[0];
    const passwordMatches = await this.passwordService.verify(
      staff.passwordHash,
      dto.password,
    );

    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const familyId = randomUUID();
    const tokens = await this.issueTokenPair(staff, familyId, meta);

    await this.prisma.staffUser.update({
      where: { id: staff.id },
      data: { lastLoginAt: new Date() },
    });

    this.logger.log({
      msg: 'Staff login successful',
      staffId: staff.id,
      restaurantId: staff.restaurantId,
      role: staff.role,
    });

    return tokens;
  }

  async refresh(
    refreshToken: string,
    meta: RequestMeta = {},
  ): Promise<AuthTokensResponseDto> {
    const refreshSecret = this.configService.get('JWT_REFRESH_SECRET', {
      infer: true,
    });

    let payload: StaffRefreshJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<StaffRefreshJwtPayload>(
        refreshToken,
        { secret: refreshSecret },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (
      payload.tokenType !== 'refresh' ||
      !payload.sub ||
      !payload.familyId ||
      !payload.jti
    ) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const tokenHash = this.hashToken(refreshToken);
    const existing = await this.prisma.staffRefreshToken.findUnique({
      where: { tokenHash },
      include: { staffUser: true },
    });

    if (!existing) {
      throw new UnauthorizedException('Refresh token not recognized');
    }

    if (existing.revokedAt !== null) {
      this.logger.warn({
        msg: 'Refresh token reuse detected; revoking entire token family',
        staffId: existing.staffUserId,
        familyId: existing.familyId,
      });
      await this.prisma.staffRefreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException(
        'Refresh token reuse detected; session revoked',
      );
    }

    if (existing.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    if (!existing.staffUser.isActive) {
      throw new UnauthorizedException('Staff account is inactive');
    }

    return this.rotateRefreshToken(
      existing.id,
      existing.staffUser,
      existing.familyId,
      meta,
    );
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = this.hashToken(refreshToken);
    const existing = await this.prisma.staffRefreshToken.findUnique({
      where: { tokenHash },
      select: { id: true, familyId: true, revokedAt: true },
    });

    if (!existing || existing.revokedAt !== null) {
      return;
    }

    await this.prisma.staffRefreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getProfile(staffId: string): Promise<StaffProfileDto> {
    const staff = await this.prisma.staffUser.findUnique({
      where: { id: staffId },
      select: {
        id: true,
        restaurantId: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
      },
    });

    if (!staff || !staff.isActive) {
      throw new UnauthorizedException('Staff account is inactive or not found');
    }

    return {
      id: staff.id,
      restaurantId: staff.restaurantId,
      name: staff.name,
      email: staff.email,
      phone: staff.phone,
      role: staff.role,
    };
  }

  private async issueTokenPair(
    staff: StaffUser,
    familyId: string,
    meta: RequestMeta,
  ): Promise<AuthTokensResponseDto> {
    const { accessToken, refreshToken, expiresInSeconds, refreshExpiresAt } =
      await this.signTokens(staff, familyId);

    await this.prisma.staffRefreshToken.create({
      data: {
        staffUserId: staff.id,
        tokenHash: this.hashToken(refreshToken),
        familyId,
        expiresAt: refreshExpiresAt,
        userAgent: meta.userAgent?.slice(0, 512),
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresInSeconds,
      staff: this.toStaffProfile(staff),
    };
  }

  private async rotateRefreshToken(
    previousTokenId: string,
    staff: StaffUser,
    familyId: string,
    meta: RequestMeta,
  ): Promise<AuthTokensResponseDto> {
    const { accessToken, refreshToken, expiresInSeconds, refreshExpiresAt } =
      await this.signTokens(staff, familyId);
    const newTokenHash = this.hashToken(refreshToken);

    await this.prisma.$transaction(async (tx) => {
      const created = await tx.staffRefreshToken.create({
        data: {
          staffUserId: staff.id,
          tokenHash: newTokenHash,
          familyId,
          expiresAt: refreshExpiresAt,
          userAgent: meta.userAgent?.slice(0, 512),
          ipAddress: meta.ipAddress?.slice(0, 64),
        },
      });

      await tx.staffRefreshToken.update({
        where: { id: previousTokenId },
        data: {
          revokedAt: new Date(),
          replacedByTokenId: created.id,
        },
      });
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresInSeconds,
      staff: this.toStaffProfile(staff),
    };
  }

  private async signTokens(staff: StaffUser, familyId: string) {
    const accessSecret = this.configService.get('JWT_ACCESS_SECRET', {
      infer: true,
    });
    const refreshSecret = this.configService.get('JWT_REFRESH_SECRET', {
      infer: true,
    });
    const accessExpiresIn = this.configService.get('JWT_ACCESS_EXPIRES_IN', {
      infer: true,
    });
    const refreshExpiresIn = this.configService.get('JWT_REFRESH_EXPIRES_IN', {
      infer: true,
    });

    const accessMs = parseDurationToMs(accessExpiresIn);
    const refreshMs = parseDurationToMs(refreshExpiresIn);

    const accessPayload: StaffJwtPayload = {
      sub: staff.id,
      restaurantId: staff.restaurantId,
      role: staff.role,
      name: staff.name,
      tokenType: 'access',
    };

    const refreshPayload: StaffRefreshJwtPayload = {
      sub: staff.id,
      restaurantId: staff.restaurantId,
      familyId,
      jti: randomUUID(),
      tokenType: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: accessSecret,
        expiresIn: Math.floor(accessMs / 1000),
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: refreshSecret,
        expiresIn: Math.floor(refreshMs / 1000),
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresInSeconds: Math.floor(accessMs / 1000),
      refreshExpiresAt: new Date(Date.now() + refreshMs),
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async verifyOwnerCredentials(
    restaurantId: string,
    identifier: string,
    password: string,
  ): Promise<StaffUser> {
    const rawIdentifier = identifier.trim();
    const isEmail = rawIdentifier.includes('@');
    const normalizedPhone = isEmail
      ? null
      : normalizeIndianPhone(rawIdentifier);

    if (!isEmail && !normalizedPhone) {
      await this.passwordService.verify(DUMMY_ARGON2_HASH, password);
      throw new UnauthorizedException('Invalid owner ID or password');
    }

    const owner = await this.prisma.staffUser.findFirst({
      where: {
        restaurantId,
        role: StaffRole.owner,
        isActive: true,
        ...(isEmail
          ? { email: rawIdentifier.toLowerCase() }
          : { phone: normalizedPhone! }),
      },
    });

    if (!owner) {
      await this.passwordService.verify(DUMMY_ARGON2_HASH, password);
      throw new UnauthorizedException('Invalid owner ID or password');
    }

    const valid = await this.passwordService.verify(
      owner.passwordHash,
      password,
    );
    if (!valid) {
      throw new UnauthorizedException('Invalid owner ID or password');
    }

    return owner;
  }

  private toStaffProfile(staff: StaffUser): StaffProfileDto {
    return {
      id: staff.id,
      restaurantId: staff.restaurantId,
      name: staff.name,
      email: staff.email,
      phone: staff.phone,
      role: staff.role,
    };
  }
}
