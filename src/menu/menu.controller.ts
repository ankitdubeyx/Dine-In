import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  ApiQuery,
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
  CreateAddonDto,
  CreateCategoryDto,
  CreateMenuItemDto,
  CreateVariantDto,
  ToggleItemAvailabilityDto,
  UpdateAddonDto,
  UpdateCategoryDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
} from './dto/menu.dto';
import { MenuService } from './menu.service';

@ApiTags('Menu')
@Controller()
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  @Get('r/:slug/menu')
  @ApiOperation({
    summary:
      'Public customer menu (only active categories, available items, and IST timing windows)',
  })
  getPublicMenu(@Param('slug') slug: string) {
    return this.menuService.getPublicMenuBySlug(slug);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('menu')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Staff view of full menu including out-of-stock items' })
  getStaffMenu(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.menuService.getStaffMenu(staff.restaurantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('menu/categories')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'List menu categories' })
  listCategories(@CurrentStaff() staff: AuthenticatedStaff) {
    return this.menuService.listCategories(staff.restaurantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('menu/categories')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Create a menu category' })
  createCategory(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.menuService.createCategory(staff.restaurantId, staff.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('menu/categories/:id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update a menu category' })
  updateCategory(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.menuService.updateCategory(
      staff.restaurantId,
      staff.id,
      id,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Delete('menu/categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Delete a menu category' })
  async deleteCategory(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.menuService.deleteCategory(staff.restaurantId, staff.id, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Get('menu/items')
  @ApiBearerAuth('bearer')
  @ApiQuery({ name: 'categoryId', required: false })
  @ApiOperation({ summary: 'List menu items' })
  listItems(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.menuService.listItems(staff.restaurantId, categoryId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('menu/items')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Create a menu item' })
  createItem(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Body() dto: CreateMenuItemDto,
  ) {
    return this.menuService.createItem(staff.restaurantId, staff.id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('menu/items/:id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update a menu item (price changes are audited)' })
  updateItem(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuItemDto,
  ) {
    return this.menuService.updateItem(staff.restaurantId, staff.id, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(
    StaffRole.owner,
    StaffRole.manager,
    StaffRole.waiter,
    StaffRole.kitchen,
  )
  @Patch('menu/items/:id/availability')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Instant out-of-stock toggle for a menu item' })
  toggleAvailability(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleItemAvailabilityDto,
  ) {
    return this.menuService.toggleAvailability(
      staff.restaurantId,
      staff.id,
      id,
      dto.isAvailable,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('menu/items/:id/image')
  @ApiBearerAuth('bearer')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({ summary: 'Upload or replace menu item image' })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_BYTES },
    }),
  )
  uploadItemImage(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.menuService.uploadItemImage(
      staff.restaurantId,
      staff.id,
      id,
      file,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Delete('menu/items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Delete a menu item' })
  async deleteItem(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.menuService.deleteItem(staff.restaurantId, staff.id, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('menu/items/:id/variants')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Add a variant (e.g. Half / Full) to a menu item' })
  createVariant(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateVariantDto,
  ) {
    return this.menuService.createVariant(
      staff.restaurantId,
      staff.id,
      id,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('menu/variants/:id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update a menu item variant' })
  updateVariant(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVariantDto,
  ) {
    return this.menuService.updateVariant(
      staff.restaurantId,
      staff.id,
      id,
      dto,
    );
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Delete('menu/variants/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Delete a menu item variant' })
  async deleteVariant(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.menuService.deleteVariant(staff.restaurantId, staff.id, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Post('menu/items/:id/addons')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Add an addon to a menu item' })
  createAddon(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAddonDto,
  ) {
    return this.menuService.createAddon(staff.restaurantId, staff.id, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Patch('menu/addons/:id')
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update a menu item addon' })
  updateAddon(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAddonDto,
  ) {
    return this.menuService.updateAddon(staff.restaurantId, staff.id, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.owner, StaffRole.manager)
  @Delete('menu/addons/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Delete a menu item addon' })
  async deleteAddon(
    @CurrentStaff() staff: AuthenticatedStaff,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.menuService.deleteAddon(staff.restaurantId, staff.id, id);
  }
}
