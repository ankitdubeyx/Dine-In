import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { StaffRole } from '@prisma/client';
import { memoryStorage } from 'multer';
import { CurrentStaff } from '../auth/decorators/current-staff.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedStaff } from '../auth/interfaces/jwt-payload.interface';
import { MAX_IMAGE_BYTES } from '../common/utils/upload.util';
import {
  UpdateRestaurantDto,
  UpdateRestaurantStatusDto,
} from './dto/update-restaurant.dto';
import { RestaurantsService } from './restaurants.service';

@ApiTags('Restaurants')
@Controller()
export class RestaurantsController {
  constructor(private readonly restaurantsService: RestaurantsService) {}

  @Get('r/:slug/info')
  @ApiOperation({
    summary: 'Public restaurant profile, timings, FSSAI, and DPDP compliance info',
  })
  getPublicInfo(@Param('slug') slug: string) {
    return this.restaurantsService.getPublicInfoBySlug(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('restaurant')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get authenticated staff restaurant & settings' })
  getForStaff(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.restaurantsService.getRestaurantForStaff(staff.restaurantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('restaurant')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update restaurant profile, GST/FSSAI, or settings' })
  updateRestaurant(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: UpdateRestaurantDto,
  ) {
    return this.restaurantsService.updateRestaurant(
      staff.restaurantId,
      staff.id,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('restaurant/status')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Toggle restaurant open/closed or pause/resume orders' })
  updateStatus(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: UpdateRestaurantStatusDto,
  ) {
    return this.restaurantsService.updateOperationalStatus(
      staff.restaurantId,
      staff.id,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('restaurant/logo')
  @ApiBearerAuth('bearer')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({ summary: 'Upload or replace restaurant logo image' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_BYTES },
    }),
  )
  uploadLogo(
    @CurrentStaff() staff: AuthenticatedStaff,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.restaurantsService.uploadLogo(
      staff.restaurantId,
      staff.id,
      file,
    );
  }
}
