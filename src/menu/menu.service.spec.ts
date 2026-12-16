import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { StorageProvider } from '../storage/storage.interface';
import { MenuService } from './menu.service';

describe('MenuService', () => {
  let service: MenuService;
  let prismaMock: {
    restaurant: { findUnique: jest.Mock };
    category: { findMany: jest.Mock };
    menuItem: { findFirst: jest.Mock; update: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditMock: { log: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      restaurant: { findUnique: jest.fn() },
      category: { findMany: jest.fn() },
      menuItem: { findFirst: jest.fn(), update: jest.fn() },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(prismaMock),
      ),
    };
    auditMock = { log: jest.fn() };
    const storageMock = { upload: jest.fn(), delete: jest.fn() };

    service = new MenuService(
      prismaMock as unknown as PrismaService,
      auditMock as unknown as AuditService,
      storageMock as unknown as StorageProvider,
    );
  });

  it('filters public menu by IST time windows and hides empty categories', async () => {
    prismaMock.restaurant.findUnique.mockResolvedValue({
      id: 'rest-1',
      name: 'Mogal Mangalam',
      slug: 'mogal-mangalam',
      isOpen: true,
      acceptingOrders: true,
    });

    // 07:00 UTC = 12:30 IST (breakfast 08:00-11:00 should be hidden; lunch 11:30-15:30 visible)
    const ist1230 = new Date('2026-12-12T07:00:00Z');

    prismaMock.category.findMany.mockResolvedValue([
      {
        id: 'cat-breakfast',
        restaurantId: 'rest-1',
        name: 'Breakfast',
        description: null,
        sortOrder: 1,
        isActive: true,
        availableFrom: '08:00',
        availableTo: '11:00',
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [
          {
            id: 'item-idli',
            restaurantId: 'rest-1',
            categoryId: 'cat-breakfast',
            name: 'Idli',
            description: null,
            pricePaise: 9000,
            imageUrl: null,
            isVeg: true,
            vegTag: 'veg',
            supportsSpiceLevel: false,
            spiceLevels: [],
            isAvailable: true,
            availableFrom: null,
            availableTo: null,
            sortOrder: 1,
            gstRate: null,
            variants: [],
            addons: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      },
      {
        id: 'cat-mains',
        restaurantId: 'rest-1',
        name: 'Mains',
        description: null,
        sortOrder: 2,
        isActive: true,
        availableFrom: '11:30',
        availableTo: '23:00',
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [
          {
            id: 'item-paneer',
            restaurantId: 'rest-1',
            categoryId: 'cat-mains',
            name: 'Paneer Tikka',
            description: null,
            pricePaise: 28000,
            imageUrl: null,
            isVeg: true,
            vegTag: 'veg',
            supportsSpiceLevel: true,
            spiceLevels: ['mild', 'medium'],
            isAvailable: true,
            availableFrom: null,
            availableTo: null,
            sortOrder: 1,
            gstRate: null,
            variants: [],
            addons: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      },
    ]);

    const res = await service.getPublicMenuBySlug('mogal-mangalam', ist1230);

    expect(res.categories).toHaveLength(1);
    expect(res.categories[0].name).toBe('Mains');
    expect(res.categories[0].items[0].price).toBe(280);
    expect(res.categories[0].items[0].pricePaise).toBe(28000);
  });

  it('writes an audit log entry when updating item price', async () => {
    const existing = {
      id: 'item-1',
      restaurantId: 'rest-1',
      categoryId: 'cat-1',
      name: 'Butter Naan',
      description: null,
      pricePaise: 6000,
      imageUrl: null,
      isVeg: true,
      vegTag: 'veg',
      supportsSpiceLevel: false,
      spiceLevels: [],
      isAvailable: true,
      availableFrom: null,
      availableTo: null,
      sortOrder: 1,
      gstRate: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prismaMock.menuItem.findFirst.mockResolvedValue(existing);
    prismaMock.menuItem.update.mockResolvedValue({
      ...existing,
      pricePaise: 7000,
      variants: [],
      addons: [],
    });

    const updated = await service.updateItem('rest-1', 'owner-1', 'item-1', {
      price: 70,
    });

    expect(updated.price).toBe(70);
    expect(auditMock.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'menu.item_update',
        before: expect.objectContaining({ pricePaise: 6000 }),
        after: expect.objectContaining({ pricePaise: 7000 }),
      }),
      expect.anything(),
    );
  });
});
