import { PrismaClient } from '@prisma/client';
import { RESTAURANT_MENU_CATEGORIES } from './menu-data';
import { seedMenuForRestaurant } from './menu-seeder';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const slug = process.env.SYNC_RESTAURANT_SLUG || 'mogal-mangalam';
  const restaurant = await prisma.restaurant.findUnique({ where: { slug } });
  if (!restaurant) {
    throw new Error(`Restaurant '${slug}' not found. Run prisma db seed first.`);
  }

  const res = await seedMenuForRestaurant(
    prisma,
    restaurant.id,
    RESTAURANT_MENU_CATEGORIES,
    true,
  );

  console.log(
    `Replaced menu for '${restaurant.name}' (${restaurant.slug}): ${res.categoriesCount} categories, ${res.itemsCount} menu items.`,
  );
}

main()
  .catch((err) => {
    console.error('Menu sync failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
