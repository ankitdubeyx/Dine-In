import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Category,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  Prisma,
  VegTag,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { paiseToRupees, rupeesToPaise } from '../common/utils/money.util';
import { isWithinIstTimeWindow } from '../common/utils/time.util';
import { validateImageFile } from '../common/utils/upload.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  STORAGE_PROVIDER_TOKEN,
  type StorageProvider,
} from '../storage/storage.interface';
import type {
  CreateAddonDto,
  CreateCategoryDto,
  CreateMenuItemDto,
  CreateVariantDto,
  UpdateAddonDto,
  UpdateCategoryDto,
  UpdateMenuItemDto,
  UpdateVariantDto,
} from './dto/menu.dto';

type MenuItemWithRelations = MenuItem & {
  variants: MenuItemVariant[];
  addons: MenuItemAddon[];
};

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    @Inject(STORAGE_PROVIDER_TOKEN)
    private readonly storage: StorageProvider,
  ) {}

  async getPublicMenuBySlug(slug: string, now: Date = new Date()) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug: slug.trim().toLowerCase() },
      select: {
        id: true,
        name: true,
        slug: true,
        isOpen: true,
        acceptingOrders: true,
      },
    });

    if (!restaurant) {
      throw new NotFoundException(`Restaurant '${slug}' not found`);
    }

    const categories = await this.prisma.category.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        items: {
          where: { isAvailable: true },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            variants: {
              where: { isAvailable: true },
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            },
            addons: {
              where: { isAvailable: true },
              orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            },
          },
        },
      },
    });

    const visibleCategories = categories
      .filter((cat) =>
        isWithinIstTimeWindow(cat.availableFrom, cat.availableTo, now),
      )
      .map((cat) => {
        const availableItems = cat.items
          .filter((item) =>
            isWithinIstTimeWindow(item.availableFrom, item.availableTo, now),
          )
          .map((item) => this.serializeMenuItem(item));

        return {
          ...this.serializeCategory(cat),
          items: availableItems,
        };
      })
      .filter((cat) => cat.items.length > 0);

    return {
      restaurant,
      categories: visibleCategories,
    };
  }

  async getStaffMenu(restaurantId: string) {
    const categories = await this.prisma.category.findMany({
      where: { restaurantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        items: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: {
            variants: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
            addons: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
          },
        },
      },
    });

    return categories.map((cat) => ({
      ...this.serializeCategory(cat),
      items: cat.items.map((item) => this.serializeMenuItem(item)),
    }));
  }

  async listCategories(restaurantId: string) {
    const categories = await this.prisma.category.findMany({
      where: { restaurantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return categories.map((c) => this.serializeCategory(c));
  }

  async createCategory(
    restaurantId: string,
    actorId: string,
    dto: CreateCategoryDto,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.category.create({
          data: {
            restaurantId,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            sortOrder: dto.sortOrder ?? 0,
            isActive: dto.isActive ?? true,
            availableFrom: dto.availableFrom ?? null,
            availableTo: dto.availableTo ?? null,
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.category_create',
            entity: 'category',
            entityId: created.id,
            after: { name: created.name },
          },
          tx,
        );

        return this.serializeCategory(created);
      });
    } catch (err) {
      this.handleUniqueConflict(err, 'Category with this name already exists');
    }
  }

  async updateCategory(
    restaurantId: string,
    actorId: string,
    categoryId: string,
    dto: UpdateCategoryDto,
  ) {
    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.category.update({
          where: { id: categoryId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.description !== undefined
              ? { description: dto.description?.trim() || null }
              : {}),
            ...(dto.sortOrder !== undefined
              ? { sortOrder: dto.sortOrder }
              : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
            ...(dto.availableFrom !== undefined
              ? { availableFrom: dto.availableFrom }
              : {}),
            ...(dto.availableTo !== undefined
              ? { availableTo: dto.availableTo }
              : {}),
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.category_update',
            entity: 'category',
            entityId: categoryId,
            before: { name: existing.name, isActive: existing.isActive },
            after: { name: saved.name, isActive: saved.isActive },
          },
          tx,
        );

        return saved;
      });

      return this.serializeCategory(updated);
    } catch (err) {
      this.handleUniqueConflict(err, 'Category with this name already exists');
    }
  }

  async deleteCategory(
    restaurantId: string,
    actorId: string,
    categoryId: string,
  ): Promise<void> {
    const existing = await this.prisma.category.findFirst({
      where: { id: categoryId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.category.delete({ where: { id: categoryId } });
      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.category_delete',
          entity: 'category',
          entityId: categoryId,
          before: { name: existing.name },
        },
        tx,
      );
    });
  }

  async listItems(restaurantId: string, categoryId?: string) {
    const items = await this.prisma.menuItem.findMany({
      where: {
        restaurantId,
        ...(categoryId ? { categoryId } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        variants: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
        addons: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
      },
    });
    return items.map((item) => this.serializeMenuItem(item));
  }

  async createItem(
    restaurantId: string,
    actorId: string,
    dto: CreateMenuItemDto,
  ) {
    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, restaurantId },
    });
    if (!category) {
      throw new BadRequestException('Category does not belong to this restaurant');
    }

    const { isVeg, vegTag } = this.resolveVegFields(dto.isVeg, dto.vegTag);
    const pricePaise = rupeesToPaise(dto.price);

    const created = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.menuItem.create({
        data: {
          restaurantId,
          categoryId: dto.categoryId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          pricePaise,
          isVeg,
          vegTag,
          supportsSpiceLevel: dto.supportsSpiceLevel ?? false,
          ...(dto.spiceLevels ? { spiceLevels: dto.spiceLevels } : {}),
          isAvailable: dto.isAvailable ?? true,
          availableFrom: dto.availableFrom ?? null,
          availableTo: dto.availableTo ?? null,
          sortOrder: dto.sortOrder ?? 0,
          gstRate:
            dto.gstRate !== undefined && dto.gstRate !== null
              ? new Prisma.Decimal(dto.gstRate)
              : null,
        },
        include: { variants: true, addons: true },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.item_create',
          entity: 'menu_item',
          entityId: saved.id,
          after: { name: saved.name, pricePaise: saved.pricePaise },
        },
        tx,
      );

      return saved;
    });

    return this.serializeMenuItem(created);
  }

  async updateItem(
    restaurantId: string,
    actorId: string,
    itemId: string,
    dto: UpdateMenuItemDto,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    if (dto.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, restaurantId },
      });
      if (!category) {
        throw new BadRequestException(
          'Category does not belong to this restaurant',
        );
      }
    }

    const vegUpdate =
      dto.isVeg !== undefined || dto.vegTag !== undefined
        ? this.resolveVegFields(
            dto.isVeg ?? existing.isVeg,
            dto.vegTag ?? existing.vegTag,
          )
        : undefined;

    const pricePaise =
      dto.price !== undefined ? rupeesToPaise(dto.price) : undefined;

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.menuItem.update({
        where: { id: itemId },
        data: {
          ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(pricePaise !== undefined ? { pricePaise } : {}),
          ...(vegUpdate ? { isVeg: vegUpdate.isVeg, vegTag: vegUpdate.vegTag } : {}),
          ...(dto.supportsSpiceLevel !== undefined
            ? { supportsSpiceLevel: dto.supportsSpiceLevel }
            : {}),
          ...(dto.spiceLevels !== undefined
            ? { spiceLevels: dto.spiceLevels }
            : {}),
          ...(dto.isAvailable !== undefined
            ? { isAvailable: dto.isAvailable }
            : {}),
          ...(dto.availableFrom !== undefined
            ? { availableFrom: dto.availableFrom }
            : {}),
          ...(dto.availableTo !== undefined
            ? { availableTo: dto.availableTo }
            : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.gstRate !== undefined
            ? {
                gstRate:
                  dto.gstRate !== null ? new Prisma.Decimal(dto.gstRate) : null,
              }
            : {}),
        },
        include: {
          variants: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
          addons: { orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
        },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.item_update',
          entity: 'menu_item',
          entityId: itemId,
          before: {
            name: existing.name,
            pricePaise: existing.pricePaise,
            gstRate: existing.gstRate ? Number(existing.gstRate) : null,
            isAvailable: existing.isAvailable,
          },
          after: {
            name: saved.name,
            pricePaise: saved.pricePaise,
            gstRate: saved.gstRate ? Number(saved.gstRate) : null,
            isAvailable: saved.isAvailable,
          },
        },
        tx,
      );

      return saved;
    });

    return this.serializeMenuItem(updated);
  }

  async toggleAvailability(
    restaurantId: string,
    actorId: string,
    itemId: string,
    isAvailable: boolean,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.menuItem.update({
        where: { id: itemId },
        data: { isAvailable },
      });

      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.item_availability_toggle',
          entity: 'menu_item',
          entityId: itemId,
          before: { isAvailable: existing.isAvailable },
          after: { isAvailable: saved.isAvailable },
        },
        tx,
      );

      return saved;
    });

    return {
      id: updated.id,
      name: updated.name,
      isAvailable: updated.isAvailable,
    };
  }

  async uploadItemImage(
    restaurantId: string,
    actorId: string,
    itemId: string,
    file: Express.Multer.File | undefined,
  ) {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    const validated = validateImageFile(file);
    const key = `restaurants/${restaurantId}/items/${itemId}-${randomUUID()}.${validated.ext}`;
    const uploaded = await this.storage.upload({
      key,
      buffer: validated.buffer,
      contentType: validated.contentType,
    });

    if (existing.imageUrl) {
      await this.storage.delete(existing.imageUrl);
    }

    const updated = await this.prisma.menuItem.update({
      where: { id: itemId },
      data: { imageUrl: uploaded.url },
    });

    await this.auditService.log({
      restaurantId,
      actorId,
      action: 'menu.item_image_update',
      entity: 'menu_item',
      entityId: itemId,
      before: { imageUrl: existing.imageUrl },
      after: { imageUrl: updated.imageUrl },
    });

    return { id: updated.id, imageUrl: updated.imageUrl };
  }

  async deleteItem(
    restaurantId: string,
    actorId: string,
    itemId: string,
  ): Promise<void> {
    const existing = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!existing) {
      throw new NotFoundException('Menu item not found');
    }

    if (existing.imageUrl) {
      await this.storage.delete(existing.imageUrl);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItem.delete({ where: { id: itemId } });
      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.item_delete',
          entity: 'menu_item',
          entityId: itemId,
          before: { name: existing.name, pricePaise: existing.pricePaise },
        },
        tx,
      );
    });
  }

  async createVariant(
    restaurantId: string,
    actorId: string,
    itemId: string,
    dto: CreateVariantDto,
  ) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!item) {
      throw new NotFoundException('Menu item not found');
    }

    const priceDeltaPaise =
      dto.priceDelta !== undefined ? Math.round(dto.priceDelta * 100) : 0;
    const absolutePricePaise =
      dto.absolutePrice !== undefined ? rupeesToPaise(dto.absolutePrice) : null;

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.menuItemVariant.create({
          data: {
            menuItemId: itemId,
            name: dto.name.trim(),
            priceDeltaPaise,
            absolutePricePaise,
            isAvailable: dto.isAvailable ?? true,
            sortOrder: dto.sortOrder ?? 0,
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.variant_create',
            entity: 'variant',
            entityId: saved.id,
            after: {
              menuItemId: itemId,
              name: saved.name,
              priceDeltaPaise,
              absolutePricePaise,
            },
          },
          tx,
        );

        return saved;
      });

      return this.serializeVariant(created);
    } catch (err) {
      this.handleUniqueConflict(
        err,
        'Variant with this name already exists for this item',
      );
    }
  }

  async updateVariant(
    restaurantId: string,
    actorId: string,
    variantId: string,
    dto: UpdateVariantDto,
  ) {
    const existing = await this.prisma.menuItemVariant.findFirst({
      where: { id: variantId, menuItem: { restaurantId } },
    });
    if (!existing) {
      throw new NotFoundException('Variant not found');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.menuItemVariant.update({
          where: { id: variantId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.priceDelta !== undefined
              ? { priceDeltaPaise: Math.round(dto.priceDelta * 100) }
              : {}),
            ...(dto.absolutePrice !== undefined
              ? {
                  absolutePricePaise:
                    dto.absolutePrice !== null
                      ? rupeesToPaise(dto.absolutePrice)
                      : null,
                }
              : {}),
            ...(dto.isAvailable !== undefined
              ? { isAvailable: dto.isAvailable }
              : {}),
            ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.variant_update',
            entity: 'variant',
            entityId: variantId,
            before: {
              name: existing.name,
              priceDeltaPaise: existing.priceDeltaPaise,
              absolutePricePaise: existing.absolutePricePaise,
            },
            after: {
              name: saved.name,
              priceDeltaPaise: saved.priceDeltaPaise,
              absolutePricePaise: saved.absolutePricePaise,
            },
          },
          tx,
        );

        return saved;
      });

      return this.serializeVariant(updated);
    } catch (err) {
      this.handleUniqueConflict(
        err,
        'Variant with this name already exists for this item',
      );
    }
  }

  async deleteVariant(
    restaurantId: string,
    actorId: string,
    variantId: string,
  ): Promise<void> {
    const existing = await this.prisma.menuItemVariant.findFirst({
      where: { id: variantId, menuItem: { restaurantId } },
    });
    if (!existing) {
      throw new NotFoundException('Variant not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItemVariant.delete({ where: { id: variantId } });
      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.variant_delete',
          entity: 'variant',
          entityId: variantId,
          before: { name: existing.name },
        },
        tx,
      );
    });
  }

  async createAddon(
    restaurantId: string,
    actorId: string,
    itemId: string,
    dto: CreateAddonDto,
  ) {
    const item = await this.prisma.menuItem.findFirst({
      where: { id: itemId, restaurantId },
    });
    if (!item) {
      throw new NotFoundException('Menu item not found');
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.menuItemAddon.create({
          data: {
            menuItemId: itemId,
            groupName: dto.groupName?.trim() || null,
            name: dto.name.trim(),
            pricePaise: rupeesToPaise(dto.price),
            maxSelect: dto.maxSelect ?? null,
            isAvailable: dto.isAvailable ?? true,
            sortOrder: dto.sortOrder ?? 0,
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.addon_create',
            entity: 'addon',
            entityId: saved.id,
            after: {
              menuItemId: itemId,
              name: saved.name,
              pricePaise: saved.pricePaise,
            },
          },
          tx,
        );

        return saved;
      });

      return this.serializeAddon(created);
    } catch (err) {
      this.handleUniqueConflict(
        err,
        'Addon with this name already exists for this item',
      );
    }
  }

  async updateAddon(
    restaurantId: string,
    actorId: string,
    addonId: string,
    dto: UpdateAddonDto,
  ) {
    const existing = await this.prisma.menuItemAddon.findFirst({
      where: { id: addonId, menuItem: { restaurantId } },
    });
    if (!existing) {
      throw new NotFoundException('Addon not found');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.menuItemAddon.update({
          where: { id: addonId },
          data: {
            ...(dto.groupName !== undefined
              ? { groupName: dto.groupName?.trim() || null }
              : {}),
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.price !== undefined
              ? { pricePaise: rupeesToPaise(dto.price) }
              : {}),
            ...(dto.maxSelect !== undefined
              ? { maxSelect: dto.maxSelect }
              : {}),
            ...(dto.isAvailable !== undefined
              ? { isAvailable: dto.isAvailable }
              : {}),
            ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          },
        });

        await this.auditService.log(
          {
            restaurantId,
            actorId,
            action: 'menu.addon_update',
            entity: 'addon',
            entityId: addonId,
            before: { name: existing.name, pricePaise: existing.pricePaise },
            after: { name: saved.name, pricePaise: saved.pricePaise },
          },
          tx,
        );

        return saved;
      });

      return this.serializeAddon(updated);
    } catch (err) {
      this.handleUniqueConflict(
        err,
        'Addon with this name already exists for this item',
      );
    }
  }

  async deleteAddon(
    restaurantId: string,
    actorId: string,
    addonId: string,
  ): Promise<void> {
    const existing = await this.prisma.menuItemAddon.findFirst({
      where: { id: addonId, menuItem: { restaurantId } },
    });
    if (!existing) {
      throw new NotFoundException('Addon not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.menuItemAddon.delete({ where: { id: addonId } });
      await this.auditService.log(
        {
          restaurantId,
          actorId,
          action: 'menu.addon_delete',
          entity: 'addon',
          entityId: addonId,
          before: { name: existing.name },
        },
        tx,
      );
    });
  }

  private resolveVegFields(
    isVeg?: boolean,
    vegTag?: VegTag,
  ): { isVeg: boolean; vegTag: VegTag } {
    if (vegTag !== undefined) {
      return {
        vegTag,
        isVeg: vegTag === VegTag.veg,
      };
    }
    if (isVeg !== undefined) {
      return {
        isVeg,
        vegTag: isVeg ? VegTag.veg : VegTag.non_veg,
      };
    }
    return { isVeg: true, vegTag: VegTag.veg };
  }

  private serializeCategory(cat: Category) {
    return {
      id: cat.id,
      restaurantId: cat.restaurantId,
      name: cat.name,
      description: cat.description,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      availableFrom: cat.availableFrom,
      availableTo: cat.availableTo,
      createdAt: cat.createdAt,
      updatedAt: cat.updatedAt,
    };
  }

  private serializeMenuItem(item: MenuItemWithRelations) {
    return {
      id: item.id,
      restaurantId: item.restaurantId,
      categoryId: item.categoryId,
      name: item.name,
      description: item.description,
      price: paiseToRupees(item.pricePaise),
      pricePaise: item.pricePaise,
      imageUrl: item.imageUrl,
      isVeg: item.isVeg,
      vegTag: item.vegTag,
      supportsSpiceLevel: item.supportsSpiceLevel,
      spiceLevels: item.spiceLevels,
      isAvailable: item.isAvailable,
      availableFrom: item.availableFrom,
      availableTo: item.availableTo,
      sortOrder: item.sortOrder,
      gstRate: item.gstRate !== null ? Number(item.gstRate) : null,
      variants: item.variants.map((v) => this.serializeVariant(v)),
      addons: item.addons.map((a) => this.serializeAddon(a)),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private serializeVariant(v: MenuItemVariant) {
    return {
      id: v.id,
      menuItemId: v.menuItemId,
      name: v.name,
      priceDelta: paiseToRupees(v.priceDeltaPaise),
      priceDeltaPaise: v.priceDeltaPaise,
      absolutePrice:
        v.absolutePricePaise !== null
          ? paiseToRupees(v.absolutePricePaise)
          : null,
      absolutePricePaise: v.absolutePricePaise,
      isAvailable: v.isAvailable,
      sortOrder: v.sortOrder,
    };
  }

  private serializeAddon(a: MenuItemAddon) {
    return {
      id: a.id,
      menuItemId: a.menuItemId,
      groupName: a.groupName,
      name: a.name,
      price: paiseToRupees(a.pricePaise),
      pricePaise: a.pricePaise,
      maxSelect: a.maxSelect,
      isAvailable: a.isAvailable,
      sortOrder: a.sortOrder,
    };
  }

  private handleUniqueConflict(err: unknown, message: string): never {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
    throw err;
  }
}
