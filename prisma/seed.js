"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const argon2 = __importStar(require("argon2"));
const node_crypto_1 = require("node:crypto");
const prisma = new client_1.PrismaClient();
async function hashPassword(plain) {
    return argon2.hash(plain, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
    });
}
async function main() {
    const restaurant = await prisma.restaurant.upsert({
        where: { slug: 'spice-garden' },
        update: {},
        create: {
            name: 'Spice Garden Kitchen',
            slug: 'spice-garden',
            address: '12 MG Road, Indiranagar, Bengaluru, Karnataka 560038',
            gstin: '29ABCDE1234F1Z5',
            fssaiNumber: '11223344556677',
            phone: '+919876543210',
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
                    openTime: '11:00',
                    closeTime: '23:00',
                    daysOpen: [0, 1, 2, 3, 4, 5, 6],
                },
                googleReviewUrl: null,
                dpdp: {
                    retentionDays: 90,
                    privacyPolicyText: 'Your phone number is collected only with your consent to send your itemised bill PDF via WhatsApp.',
                    termsText: 'All prices are in INR. Counter payments accepted via Cash, UPI, or Card.',
                    cancellationNote: 'Orders once accepted by the kitchen cannot be cancelled. Counter staff can assist with billing queries before payment.',
                    grievanceContactName: 'Spice Garden Grievance Officer',
                    grievanceContactEmail: 'privacy@spicegarden.in',
                    grievanceContactPhone: '+919876543210',
                },
            },
        },
    });
    const defaultPassword = process.env.SEED_STAFF_PASSWORD || 'SpiceGarden@2026';
    const passwordHash = await hashPassword(defaultPassword);
    const staffSeeds = [
        {
            name: 'Aarav Sharma (Owner)',
            email: 'owner@spicegarden.in',
            phone: '+919876543210',
            role: client_1.StaffRole.owner,
        },
        {
            name: 'Priya Nair (Manager)',
            email: 'manager@spicegarden.in',
            phone: '+919876543211',
            role: client_1.StaffRole.manager,
        },
        {
            name: 'Rohan Verma (Waiter)',
            email: 'waiter@spicegarden.in',
            phone: '+919876543212',
            role: client_1.StaffRole.waiter,
        },
        {
            name: 'Chef Vikram (Kitchen)',
            email: 'kitchen@spicegarden.in',
            phone: '+919876543213',
            role: client_1.StaffRole.kitchen,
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
                qrToken: (0, node_crypto_1.randomBytes)(24).toString('base64url'),
                isActive: true,
            },
        });
    }
    const categoryDefinitions = [
        { name: 'Starters', sortOrder: 1, description: 'Tandoor & crispy appetizers' },
        { name: 'Main Course', sortOrder: 2, description: 'Rich curries & gravies' },
        { name: 'Breads & Rice', sortOrder: 3, description: 'Fresh naan & biryanis' },
        { name: 'Beverages', sortOrder: 4, description: 'Coolers & traditional drinks' },
    ];
    const categoriesByName = new Map();
    for (const cat of categoryDefinitions) {
        const record = await prisma.category.upsert({
            where: {
                restaurantId_name: { restaurantId: restaurant.id, name: cat.name },
            },
            update: {},
            create: {
                restaurantId: restaurant.id,
                name: cat.name,
                description: cat.description,
                sortOrder: cat.sortOrder,
                isActive: true,
            },
        });
        categoriesByName.set(cat.name, record.id);
    }
    const existingItems = await prisma.menuItem.count({
        where: { restaurantId: restaurant.id },
    });
    if (existingItems === 0) {
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Starters'),
                name: 'Paneer Tikka',
                description: 'Chargrilled cottage cheese marinated in hung curd and spices',
                pricePaise: 24000,
                isVeg: true,
                vegTag: client_1.VegTag.veg,
                supportsSpiceLevel: true,
                spiceLevels: ['mild', 'medium', 'spicy'],
                sortOrder: 1,
                variants: {
                    create: [
                        { name: 'Half (4 pcs)', priceDeltaPaise: 0, sortOrder: 1 },
                        { name: 'Full (8 pcs)', priceDeltaPaise: 14000, sortOrder: 2 },
                    ],
                },
                addons: {
                    create: [
                        { groupName: 'Dips', name: 'Extra Mint Chutney', pricePaise: 2500, maxSelect: 2, sortOrder: 1 },
                        { groupName: 'Extras', name: 'Butter Brush', pricePaise: 3000, maxSelect: 1, sortOrder: 2 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Starters'),
                name: 'Chicken Tandoori',
                description: 'Smoky bone-in chicken roasted in clay oven',
                pricePaise: 29000,
                isVeg: false,
                vegTag: client_1.VegTag.non_veg,
                supportsSpiceLevel: true,
                spiceLevels: ['mild', 'medium', 'spicy'],
                sortOrder: 2,
                variants: {
                    create: [
                        { name: 'Half', priceDeltaPaise: 0, sortOrder: 1 },
                        { name: 'Full', priceDeltaPaise: 23000, sortOrder: 2 },
                    ],
                },
                addons: {
                    create: [
                        { groupName: 'Dips', name: 'Garlic Mayo', pricePaise: 3000, maxSelect: 2, sortOrder: 1 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Main Course'),
                name: 'Dal Makhani',
                description: 'Slow-simmered black lentils finished with cream and butter',
                pricePaise: 26000,
                isVeg: true,
                vegTag: client_1.VegTag.veg,
                supportsSpiceLevel: false,
                sortOrder: 1,
                addons: {
                    create: [
                        { groupName: 'Extras', name: 'Extra White Butter', pricePaise: 4000, maxSelect: 1, sortOrder: 1 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Main Course'),
                name: 'Butter Chicken',
                description: 'Tender tandoori chicken in velvety tomato-cashew gravy',
                pricePaise: 34000,
                isVeg: false,
                vegTag: client_1.VegTag.non_veg,
                supportsSpiceLevel: true,
                spiceLevels: ['mild', 'medium'],
                sortOrder: 2,
                variants: {
                    create: [
                        { name: 'Boneless Regular', priceDeltaPaise: 0, sortOrder: 1 },
                        { name: 'Boneless Large', absolutePricePaise: 49000, sortOrder: 2 },
                    ],
                },
                addons: {
                    create: [
                        { groupName: 'Extras', name: 'Extra Cream', pricePaise: 3500, maxSelect: 1, sortOrder: 1 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Breads & Rice'),
                name: 'Garlic Naan',
                description: 'Tandoor-baked leavened flatbread topped with roasted garlic',
                pricePaise: 7000,
                isVeg: true,
                vegTag: client_1.VegTag.veg,
                supportsSpiceLevel: false,
                sortOrder: 1,
                addons: {
                    create: [
                        { groupName: 'Cheese', name: 'Stuffed Cheese', pricePaise: 4500, maxSelect: 1, sortOrder: 1 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Breads & Rice'),
                name: 'Egg Dum Biryani',
                description: 'Fragrant basmati rice layered with spiced boiled eggs & herbs',
                pricePaise: 25000,
                isVeg: false,
                vegTag: client_1.VegTag.egg,
                supportsSpiceLevel: true,
                spiceLevels: ['mild', 'medium', 'spicy'],
                sortOrder: 2,
                addons: {
                    create: [
                        { groupName: 'Sides', name: 'Extra Boiled Egg', pricePaise: 3000, maxSelect: 2, sortOrder: 1 },
                        { groupName: 'Sides', name: 'Burani Raita', pricePaise: 4000, maxSelect: 1, sortOrder: 2 },
                    ],
                },
            },
        });
        await prisma.menuItem.create({
            data: {
                restaurantId: restaurant.id,
                categoryId: categoriesByName.get('Beverages'),
                name: 'Fresh Lime Soda',
                description: 'Chilled sparkling lime cooler (sweet / salted)',
                pricePaise: 9000,
                isVeg: true,
                vegTag: client_1.VegTag.veg,
                supportsSpiceLevel: false,
                sortOrder: 1,
                variants: {
                    create: [
                        { name: 'Sweet', priceDeltaPaise: 0, sortOrder: 1 },
                        { name: 'Salted', priceDeltaPaise: 0, sortOrder: 2 },
                        { name: 'Mix', priceDeltaPaise: 0, sortOrder: 3 },
                    ],
                },
            },
        });
    }
    console.log('Seed completed successfully!');
    console.log(`Restaurant: ${restaurant.name} (slug: ${restaurant.slug})`);
    console.log('Staff login password (dev):', defaultPassword);
    console.log('Staff accounts: owner@spicegarden.in, manager@spicegarden.in, waiter@spicegarden.in, kitchen@spicegarden.in');
}
main()
    .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
//# sourceMappingURL=seed.js.map