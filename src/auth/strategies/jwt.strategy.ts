import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { EnvConfig } from '../../config/env.schema';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  AuthenticatedStaff,
  StaffJwtPayload,
} from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService<EnvConfig, true>,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        ExtractJwt.fromUrlQueryParameter('accessToken'),
      ]),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_ACCESS_SECRET', { infer: true }),
    });
  }

  async validate(payload: StaffJwtPayload): Promise<AuthenticatedStaff> {
    if (payload.tokenType !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid access token');
    }

    const staff = await this.prisma.staffUser.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        restaurantId: true,
        role: true,
        name: true,
        email: true,
        phone: true,
        isActive: true,
      },
    });

    if (!staff || !staff.isActive) {
      throw new UnauthorizedException('Staff account is inactive or not found');
    }

    return {
      id: staff.id,
      restaurantId: staff.restaurantId,
      role: staff.role,
      name: staff.name,
      email: staff.email,
      phone: staff.phone,
    };
  }
}
