import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { ReviewStatus, StaffRole, TableSession } from '@prisma/client';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { AllowClosedSession } from '../sessions/decorators/allow-closed-session.decorator';
import { CurrentSession } from '../sessions/decorators/current-session.decorator';
import { SessionTokenGuard } from '../sessions/guards/session-token.guard';
import {
  CreateReviewDto,
  ModerateReviewDto,
  ReplyReviewDto,
} from './dto/review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('Reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @UseGuards(SessionTokenGuard)
  @AllowClosedSession()
  @Post('sessions/:id/review')
  @ApiSecurity('session-token')
  @ApiOperation({
    summary:
      'Submit verified review (paid/closed session only; returns Google review link to all ratings)',
  })
  submitReview(
    @CurrentSession() session: TableSession,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewsService.submitReview(session, dto);
  }

  @Get('r/:slug/reviews')
  @ApiOperation({ summary: 'Public visible reviews & average rating' })
  getPublicReviews(@Param('slug') slug: string) {
    return this.reviewsService.getPublicReviewsBySlug(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Get('reviews')
  @ApiBearerAuth('bearer')
  @ApiQuery({ name: 'status', required: false, enum: ReviewStatus })
  @ApiOperation({ summary: 'Staff list all reviews with rating summary' })
  listReviews(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query('status') status?: ReviewStatus,
  ) {
    return this.reviewsService.listStaffReviews(staff.restaurantId, status);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('reviews/:id/reply')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Owner/manager replies to a customer review' })
  reply(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) reviewId: string,
    @Body() dto: ReplyReviewDto,
  ) {
    return this.reviewsService.replyToReview(
      staff.restaurantId,
      staff.id,
      reviewId,
      dto.reply,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('reviews/:id/moderation')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Hide, flag, or restore a review' })
  moderate(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) reviewId: string,
    @Body() dto: ModerateReviewDto,
  ) {
    return this.reviewsService.moderateReview(
      staff.restaurantId,
      staff.id,
      reviewId,
      dto.status,
    );
  }
}
