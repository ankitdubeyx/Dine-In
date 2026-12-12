import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Coupon, CouponType, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { paiseToRupees, rupeesToPaise } from '../common/utils/money.util';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateCouponDto, UpdateCouponDto } from './dto/coupon.dto';

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(restaurantId: string) {
    const coupons = await this.prisma.coupon.findMany({
      where: { restaurantId },
      orderBy: [{ createdAt: 'desc' }],
    });
    return coupons.map((c) => this.serialize(c));
  }

  async create(restaurantId: string, actorId: string, dto: CreateCouponDto) {
    if (dto.type === CouponType.percent && dto.value > 100) {
      throw new BadRequestException('Percent coupon value cannot exceed 100');
    }

    const code = dto.code.trim().toUpperCase();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const coupon = await tx.coupon.create({
          data: {
            restaurantId,
            code,
            type: dto.type,
            value: new Prisma.Decimal(dto.value),
            minOrderPaise:
              dto.minOrder !== undefined ? rupeesToPaise(dto.minOrder) : 0,
            validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
            validTo: dto.validTo ? new Date(dto.validTo) : null,
            usageLimit: dto.usageLimit ?? null,
            isActive: dto.isActive ?? true,
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'coupon.create',
            entity: 'coupon',
            entityId: coupon.id,
            after: { code, type: dto.type, value: dto.value },
          },
          tx,
        );

        return coupon;
      });
      return this.serialize(created);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(`Coupon '${code}' already exists`);
      }
      throw err;
    }
  }

  async update(
    restaurantId: string,
    actorId: string,
    couponId: string,
    dto: UpdateCouponDto,
  ) {
    const existing = await this.prisma.coupon.findFirst({
      where: { id: couponId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Coupon not found');
    }

    const effectiveType = dto.type ?? existing.type;
    const effectiveValue = dto.value ?? Number(existing.value);
    if (effectiveType === CouponType.percent && effectiveValue > 100) {
      throw new BadRequestException('Percent coupon value cannot exceed 100');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.coupon.update({
        where: { id: couponId },
        data: {
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.value !== undefined
            ? { value: new Prisma.Decimal(dto.value) }
            : {}),
          ...(dto.minOrder !== undefined
            ? { minOrderPaise: rupeesToPaise(dto.minOrder) }
            : {}),
          ...(dto.validFrom !== undefined
            ? { validFrom: dto.validFrom ? new Date(dto.validFrom) : null }
            : {}),
          ...(dto.validTo !== undefined
            ? { validTo: dto.validTo ? new Date(dto.validTo) : null }
            : {}),
          ...(dto.usageLimit !== undefined
            ? { usageLimit: dto.usageLimit }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'coupon.update',
          entity: 'coupon',
          entityId: couponId,
          before: { isActive: existing.isActive },
          after: { isActive: saved.isActive },
        },
        tx,
      );

      return saved;
    });

    return this.serialize(updated);
  }

  async remove(
    restaurantId: string,
    actorId: string,
    couponId: string,
  ): Promise<void> {
    const existing = await this.prisma.coupon.findFirst({
      where: { id: couponId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Coupon not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.coupon.delete({ where: { id: couponId } });
      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'coupon.delete',
          entity: 'coupon',
          entityId: couponId,
          before: { code: existing.code },
        },
        tx,
      );
    });
  }

  private serialize(c: Coupon) {
    return {
      id: c.id,
      restaurantId: c.restaurantId,
      code: c.code,
      type: c.type,
      value: Number(c.value),
      minOrder: paiseToRupees(c.minOrderPaise),
      validFrom: c.validFrom,
      validTo: c.validTo,
      usageLimit: c.usageLimit,
      usedCount: c.usedCount,
      isActive: c.isActive,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }
}
