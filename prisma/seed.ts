import { PrismaClient, StaffRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { seedMenuForRestaurant } from './menu-seeder';

const prisma = new PrismaClient();

async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

async function main(): Promise<void> {
  const restaurant = await prisma.restaurant.upsert({
    where: { slug: 'mogal-mangalam' },
    update: {
      name: 'Mogal Mangalam',
      logoUrl: '/logo.jpg',
    },
    create: {
      name: 'Mogal Mangalam',
      slug: 'mogal-mangalam',
      address: 'Opp. Calcutta Public School, Ormanjhi, Ranchi, Jharkhand 835219',
      gstin: '29ABCDE1234F1Z5',
      fssaiNumber: '11223344556677',
      phone: '+917004066125',
      logoUrl: '/logo.jpg',
      isOpen: true,
      acceptingOrders: true,
      settings: {
        defaultGstRate: 5,
        serviceChargeEnabled: false,
        serviceChargePercent: 0,
        pricesIncludeTax: false,
        sessionOpenMode: 'first_scan_pending',
        rotateTokenOnClose: false,
        timings: {
          openTime: null,
          closeTime: null,
          daysOpen: [0, 1, 2, 3, 4, 5, 6],
        },
        googleReviewUrl: null,
        dpdp: {
          retentionDays: 90,
          privacyPolicyText:
            'Your phone number is collected only with your consent to send your itemised bill PDF via WhatsApp.',
          termsText:
            'All prices are in INR. Counter payments accepted via Cash, UPI, or Card.',
          cancellationNote:
            'Orders once accepted by the kitchen cannot be cancelled. Counter staff can assist with billing queries before payment.',
          grievanceContactName: 'Mogal Mangalam Grievance Officer',
          grievanceContactEmail: 'privacy@mogalmangalam.in',
          grievanceContactPhone: '+919876543210',
        },
      },
    },
  });

  // 1. Staff accounts (owner, manager, waiter, kitchen)
  const defaultPassword = process.env.SEED_STAFF_PASSWORD || 'MogalMangalam@2026';
  const passwordHash = await hashPassword(defaultPassword);

  const staffSeeds = [
    {
      name: 'Aarav Sharma (Owner)',
      email: 'owner@mogalmangalam.in',
      phone: '+919876543210',
      role: StaffRole.owner,
    },
    {
      name: 'Priya Nair (Manager)',
      email: 'manager@mogalmangalam.in',
      phone: '+919876543211',
      role: StaffRole.manager,
    },
    {
      name: 'Rohan Verma (Waiter)',
      email: 'waiter@mogalmangalam.in',
      phone: '+919876543212',
      role: StaffRole.waiter,
    },
    {
      name: 'Chef Vikram (Kitchen)',
      email: 'kitchen@mogalmangalam.in',
      phone: '+919876543213',
      role: StaffRole.kitchen,
    },
  ];

  for (const s of staffSeeds) {
    await prisma.staffUser.upsert({
      where: {
        restaurantId_email: { restaurantId: restaurant.id, email: s.email },
      },
      update: {},
      create: {
        restaurantId: restaurant.id,
        name: s.name,
        email: s.email,
        phone: s.phone,
        passwordHash,
        role: s.role,
        isActive: true,
      },
    });
  }

  // 2. 10 Tables (T1 - T10) with unguessable QR tokens
  for (let i = 1; i <= 10; i += 1) {
    const number = `T${i}`;
    await prisma.table.upsert({
      where: {
        restaurantId_number: { restaurantId: restaurant.id, number },
      },
      update: {},
      create: {
        restaurantId: restaurant.id,
        number,
        name: i <= 4 ? 'Window Zone' : i <= 8 ? 'Main Hall' : 'Garden Patio',
        capacity: i >= 9 ? 6 : 4,
        qrToken: randomBytes(24).toString('base64url'),
        isActive: true,
      },
    });
  }

  // 3. Full Restaurant Menu (22 categories, 150+ dishes)
  const menuResult = await seedMenuForRestaurant(
    prisma,
    restaurant.id,
    undefined,
    false,
  );

  console.log('Seed completed successfully!');
  console.log(`Restaurant: ${restaurant.name} (slug: ${restaurant.slug})`);
  if (menuResult.itemsCount > 0) {
    console.log(
      `Seeded ${menuResult.categoriesCount} categories and ${menuResult.itemsCount} dishes.`,
    );
  }
  console.log('Staff login password (dev):', defaultPassword);
  console.log(
    'Staff accounts: owner@mogalmangalam.in, manager@mogalmangalam.in, waiter@mogalmangalam.in, kitchen@mogalmangalam.in',
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
