import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { normalizeIndianPhone } from '../common/utils/phone.util';
import {
  getIstDayOfWeek,
  isWithinIstTimeWindow,
} from '../common/utils/time.util';
import { validateImageFile } from '../common/utils/upload.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  STORAGE_PROVIDER_TOKEN,
  type StorageProvider,
} from '../storage/storage.interface';
import type {
  UpdateRestaurantDto,
  UpdateRestaurantStatusDto,
} from './dto/update-restaurant.dto';
import {
  mergeRestaurantSettings,
  type RestaurantSettings,
} from './restaurant-settings.types';

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storage: StorageProvider,
  ) {}

  async getPublicInfoBySlug(slug: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
    });

    if (!restaurant) {
      throw new NotFoundException(`Restaurant '${slug}' not found`);
    }

    const settings = mergeRestaurantSettings(restaurant.settings);
    const currentlyWithinTimings = this.isWithinOperatingHours(settings);

    return {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      address: restaurant.address,
      gstin: restaurant.gstin,
      fssaiNumber: restaurant.fssaiNumber,
      phone: restaurant.phone,
      logoUrl: restaurant.logoUrl,
      isOpen: restaurant.isOpen,
      acceptingOrders: restaurant.acceptingOrders,
      currentlyWithinTimings,
      timings: settings.timings,
      googleReviewUrl: settings.googleReviewUrl,
      compliance: {
        privacyPolicyText: settings.dpdp.privacyPolicyText,
        termsText: settings.dpdp.termsText,
        cancellationNote: settings.dpdp.cancellationNote,
        grievanceContactName: settings.dpdp.grievanceContactName,
        grievanceContactEmail: settings.dpdp.grievanceContactEmail,
        grievanceContactPhone: settings.dpdp.grievanceContactPhone,
      },
    };
  }

  async getRestaurantForStaff(restaurantId: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!restaurant) {
      throw new NotFoundException('Restaurant not found');
    }

    return {
      ...restaurant,
      settings: mergeRestaurantSettings(restaurant.settings),
    };
  }

  async updateRestaurant(
    restaurantId: string,
    actorId: string,
    dto: UpdateRestaurantDto,
  ) {
    const existing = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    let normalizedPhone: string | null | undefined = undefined;
    if (dto.phone !== undefined) {
      if (dto.phone === null || dto.phone.trim() === '') {
        normalizedPhone = null;
      } else {
        const parsed = normalizeIndianPhone(dto.phone);
        if (!parsed) {
          throw new BadRequestException(
            'Phone must be a valid Indian mobile number',
          );
        }
        normalizedPhone = parsed;
      }
    }

    const mergedSettings = dto.settings
      ? mergeRestaurantSettings(
          existing.settings,
          dto.settings as Partial<RestaurantSettings>,
        )
      : mergeRestaurantSettings(existing.settings);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.restaurant.update({
        where: { id: restaurantId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.gstin !== undefined ? { gstin: dto.gstin } : {}),
          ...(dto.fssaiNumber !== undefined
            ? { fssaiNumber: dto.fssaiNumber }
            : {}),
          ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
          ...(dto.settings !== undefined
            ? { settings: mergedSettings as unknown as Prisma.InputJsonValue }
            : {}),
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'restaurant.update',
          entity: 'restaurant',
          entityId: restaurantId,
          before: {
            name: existing.name,
            gstin: existing.gstin,
            fssaiNumber: existing.fssaiNumber,
            settings: existing.settings,
          },
          after: {
            name: saved.name,
            gstin: saved.gstin,
            fssaiNumber: saved.fssaiNumber,
            settings: saved.settings,
          },
        },
        tx,
      );

      return saved;
    });

    return {
      ...updated,
      settings: mergeRestaurantSettings(updated.settings),
    };
  }

  async updateOperationalStatus(
    restaurantId: string,
    actorId: string,
    dto: UpdateRestaurantStatusDto,
  ) {
    if (dto.isOpen === undefined && dto.acceptingOrders === undefined) {
      throw new BadRequestException(
        'Provide isOpen or acceptingOrders to update',
      );
    }

    const existing = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.restaurant.update({
        where: { id: restaurantId },
        data: {
          ...(dto.isOpen !== undefined ? { isOpen: dto.isOpen } : {}),
          ...(dto.acceptingOrders !== undefined
            ? { acceptingOrders: dto.acceptingOrders }
            : {}),
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'restaurant.status_update',
          entity: 'restaurant',
          entityId: restaurantId,
          before: {
            isOpen: existing.isOpen,
            acceptingOrders: existing.acceptingOrders,
          },
          after: {
            isOpen: saved.isOpen,
            acceptingOrders: saved.acceptingOrders,
          },
        },
        tx,
      );

      return saved;
    });

    return {
      id: updated.id,
      isOpen: updated.isOpen,
      acceptingOrders: updated.acceptingOrders,
    };
  }

  async uploadLogo(
    restaurantId: string,
    actorId: string,
    file: Express.Multer.File | undefined,
  ) {
    const existing = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Restaurant not found');
    }

    const validated = validateImageFile(file);
    const key = `restaurants/${restaurantId}/logo-${randomUUID()}.${validated.ext}`;
    const uploaded = await this.storage.upload({
      key,
      buffer: validated.buffer,
      contentType: validated.contentType,
    });

    if (existing.logoUrl) {
      await this.storage.delete(existing.logoUrl);
    }

    const updated = await this.prisma.restaurant.update({
      where: { id: restaurantId },
      data: { logoUrl: uploaded.url },
    });

    await this.auditService.log({
      restaurantId,
      actorId,
      action: 'restaurant.logo_update',
      entity: 'restaurant',
      entityId: restaurantId,
      before: { logoUrl: existing.logoUrl },
      after: { logoUrl: updated.logoUrl },
    });

    return { logoUrl: updated.logoUrl };
  }

  isWithinOperatingHours(
    settings: RestaurantSettings,
    now: Date = new Date(),
  ): boolean {
    const daysOpen = settings.timings.daysOpen;
    if (daysOpen && daysOpen.length > 0) {
      const today = getIstDayOfWeek(now);
      if (!daysOpen.includes(today)) {
        return false;
      }
    }
    return isWithinIstTimeWindow(
      settings.timings.openTime,
      settings.timings.closeTime,
      now,
    );
  }
}
