import { PrismaClient } from '@prisma/client';
import { RESTAURANT_MENU_CATEGORIES, type SeedCategory } from './menu-data';

export async function seedMenuForRestaurant(
  prisma: PrismaClient,
  restaurantId: string,
  categories: SeedCategory[] = RESTAURANT_MENU_CATEGORIES,
  replaceExisting = false,
): Promise<{ categoriesCount: number; itemsCount: number }> {
  if (replaceExisting) {
    await prisma.category.deleteMany({ where: { restaurantId } });
  } else {
    const existingCount = await prisma.menuItem.count({
      where: { restaurantId },
    });
    if (existingCount > 0) {
      return { categoriesCount: 0, itemsCount: 0 };
    }
  }

  let itemsCount = 0;

  for (const catDef of categories) {
    const category = await prisma.category.upsert({
      where: {
        restaurantId_name: { restaurantId, name: catDef.name },
      },
      update: {
        description: catDef.description,
        sortOrder: catDef.sortOrder,
        isActive: true,
      },
      create: {
        restaurantId,
        name: catDef.name,
        description: catDef.description,
        sortOrder: catDef.sortOrder,
        isActive: true,
      },
    });

    for (let idx = 0; idx < catDef.items.length; idx += 1) {
      const item = catDef.items[idx];
      await prisma.menuItem.create({
        data: {
          restaurantId,
          categoryId: category.id,
          name: item.name,
          description: item.description ?? null,
          pricePaise: Math.round(item.priceRupees * 100),
          isVeg: item.vegTag === 'veg',
          vegTag: item.vegTag,
          supportsSpiceLevel: item.supportsSpiceLevel ?? false,
          spiceLevels: item.spiceLevels ?? ['mild', 'medium', 'spicy'],
          isAvailable: true,
          sortOrder: idx + 1,
          ...(item.variants && item.variants.length > 0
            ? {
                variants: {
                  create: item.variants.map((v, vIdx) => ({
                    name: v.name,
                    priceDeltaPaise: v.priceDeltaPaise,
                    isAvailable: true,
                    sortOrder: vIdx + 1,
                  })),
                },
              }
            : {}),
          ...(item.addons && item.addons.length > 0
            ? {
                addons: {
                  create: item.addons.map((a, aIdx) => ({
                    groupName: a.groupName ?? null,
                    name: a.name,
                    pricePaise: a.pricePaise,
                    maxSelect: a.maxSelect ?? 1,
                    isAvailable: true,
                    sortOrder: aIdx + 1,
                  })),
                },
              }
            : {}),
        },
      });
      itemsCount += 1;
    }
  }

  return { categoriesCount: categories.length, itemsCount };
}
