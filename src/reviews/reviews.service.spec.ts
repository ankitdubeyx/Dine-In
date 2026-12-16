import { BadRequestException, ConflictException } from '@nestjs/common';
import { TableSession, TableSessionStatus } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ReviewsService } from './reviews.service';

describe('ReviewsService', () => {
  let service: ReviewsService;
  let prismaMock: {
    review: { findUnique: jest.Mock; create: jest.Mock };
    order: { findMany: jest.Mock };
    restaurant: { findUniqueOrThrow: jest.Mock };
  };

  const baseSession: TableSession = {
    id: 'sess-1',
    restaurantId: 'rest-1',
    tableId: 't-1',
    status: TableSessionStatus.paid,
    sessionToken: 'tok-1',
    openedAt: new Date(),
    closedAt: null,
    customerPhone: null,
    whatsappConsent: false,
    whatsappConsentAt: null,
    phoneDeletedAt: null,
    notes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    prismaMock = {
      review: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }) => ({ id: 'rev-1', ...data })),
      },
      order: { findMany: jest.fn().mockResolvedValue([]) },
      restaurant: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          settings: { googleReviewUrl: 'https://g.page/r/mogal-mangalam/review' },
        }),
      },
    };
    service = new ReviewsService(
      prismaMock as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
    );
  });

  it('rejects review for unpaid active session', async () => {
    await expect(
      service.submitReview(
        { ...baseSession, status: TableSessionStatus.active },
        { rating: 5 },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces one review per session', async () => {
    prismaMock.review.findUnique.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      service.submitReview(baseSession, { rating: 4 }),
    ).rejects.toThrow(ConflictException);
  });

  it('always returns googleReviewUrl regardless of 1-star or 5-star rating', async () => {
    const low = await service.submitReview(baseSession, {
      rating: 1,
      comment: 'Too salty',
    });
    expect(low.googleReviewUrl).toBe('https://g.page/r/mogal-mangalam/review');

    const high = await service.submitReview(baseSession, {
      rating: 5,
      comment: 'Loved it',
    });
    expect(high.googleReviewUrl).toBe('https://g.page/r/mogal-mangalam/review');
  });
});
