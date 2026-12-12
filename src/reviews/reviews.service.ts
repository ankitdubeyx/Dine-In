import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrderStatus,
  Prisma,
  ReviewStatus,
  TableSession,
  TableSessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { mergeRestaurantSettings } from '../restaurants/restaurant-settings.types';
import type { CreateReviewDto } from './dto/review.dto';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async submitReview(session: TableSession, dto: CreateReviewDto) {
    if (
      session.status !== TableSessionStatus.paid &&
      session.status !== TableSessionStatus.closed
    ) {
      throw new BadRequestException(
        'Reviews are verified-only and can only be submitted after payment',
      );
    }

    const existing = await this.prisma.review.findUnique({
      where: { sessionId: session.id },
    });
    if (existing) {
      throw new ConflictException(
        'A review has already been submitted for this table session',
      );
    }

    let sanitizedItemRatings: Array<{
      menuItemId: string;
      itemName: string;
      rating: number;
    }> | null = null;

    if (dto.itemRatings && dto.itemRatings.length > 0) {
      const orders = await this.prisma.order.findMany({
        where: {
          sessionId: session.id,
          status: {
            in: [
              OrderStatus.accepted,
              OrderStatus.preparing,
              OrderStatus.served,
            ],
          },
        },
        include: { items: true },
      });

      const orderedItems = new Map<string, string>();
      for (const order of orders) {
        for (const item of order.items) {
          if (item.menuItemId && !item.isVoided) {
            orderedItems.set(item.menuItemId, item.itemName);
          }
        }
      }

      sanitizedItemRatings = dto.itemRatings.map((ir) => {
        const itemName = orderedItems.get(ir.menuItemId);
        if (!itemName) {
          throw new BadRequestException(
            `Menu item '${ir.menuItemId}' was not part of this paid session`,
          );
        }
        return {
          menuItemId: ir.menuItemId,
          itemName,
          rating: ir.rating,
        };
      });
    }

    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: session.restaurantId },
      select: { settings: true },
    });
    const settings = mergeRestaurantSettings(restaurant.settings);

    const review = await this.prisma.review.create({
      data: {
        restaurantId: session.restaurantId,
        sessionId: session.id,
        rating: dto.rating,
        comment: dto.comment?.trim() || null,
        itemRatings: sanitizedItemRatings
          ? (sanitizedItemRatings as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        status: ReviewStatus.visible,
      },
    });

    // Google policy compliance: show Google review link to ALL customers regardless of rating
    return {
      ...review,
      googleReviewUrl: settings.googleReviewUrl,
    };
  }

  async getPublicReviewsBySlug(slug: string) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: { id: true, name: true, settings: true },
    });
    if (!restaurant) {
      throw new NotFoundException(`Restaurant '${slug}' not found`);
    }

    const settings = mergeRestaurantSettings(restaurant.settings);
    const reviews = await this.prisma.review.findMany({
      where: { restaurantId: restaurant.id, status: ReviewStatus.visible },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        rating: true,
        comment: true,
        itemRatings: true,
        ownerReply: true,
        repliedAt: true,
        createdAt: true,
      },
    });

    return {
      restaurantName: restaurant.name,
      googleReviewUrl: settings.googleReviewUrl,
      ...this.computeRatingSummary(reviews),
      reviews,
    };
  }

  async listStaffReviews(restaurantId: string, status?: ReviewStatus) {
    const reviews = await this.prisma.review.findMany({
      where: {
        restaurantId,
        ...(status ? { status } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        session: {
          select: {
            tableId: true,
            primaryTable: { select: { number: true } },
          },
        },
      },
    });

    return {
      ...this.computeRatingSummary(reviews),
      reviews,
    };
  }

  async replyToReview(
    restaurantId: string,
    actorId: string,
    reviewId: string,
    reply: string,
  ) {
    const existing = await this.prisma.review.findFirst({
      where: { id: reviewId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Review not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.review.update({
        where: { id: reviewId },
        data: {
          ownerReply: reply.trim(),
          repliedAt: new Date(),
          repliedByStaffId: actorId,
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'review.reply',
          entity: 'review',
          entityId: reviewId,
          after: { ownerReply: saved.ownerReply },
        },
        tx,
      );

      return saved;
    });

    return updated;
  }

  async moderateReview(
    restaurantId: string,
    actorId: string,
    reviewId: string,
    status: ReviewStatus,
  ) {
    const existing = await this.prisma.review.findFirst({
      where: { id: reviewId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Review not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.review.update({
        where: { id: reviewId },
        data: { status },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'review.moderate',
          entity: 'review',
          entityId: reviewId,
          before: { status: existing.status },
          after: { status: saved.status },
        },
        tx,
      );

      return saved;
    });
  }

  private computeRatingSummary(reviews: Array<{ rating: number }>) {
    const totalReviews = reviews.length;
    if (totalReviews === 0) {
      return {
        totalReviews: 0,
        averageRating: null as number | null,
      };
    }
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return {
      totalReviews,
      averageRating: Math.round((sum / totalReviews) * 100) / 100,
    };
  }
}
