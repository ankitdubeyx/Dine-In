import { ConfigService } from '@nestjs/config';
import { compareTableNumbers, TablesService } from './tables.service';

describe('TablesService', () => {
  describe('compareTableNumbers', () => {
    it('sorts T1..T10 and plain numeric strings in natural serial order', () => {
      const input = ['T10', 'T2', 'T1', 'T9', 'T3'];
      expect([...input].sort(compareTableNumbers)).toEqual([
        'T1',
        'T2',
        'T3',
        'T9',
        'T10',
      ]);

      const plainNumbers = ['10', '2', '1', '12', '3'];
      expect([...plainNumbers].sort(compareTableNumbers)).toEqual([
        '1',
        '2',
        '3',
        '10',
        '12',
      ]);
    });
  });

  describe('list', () => {
    it('returns tables sorted in serial order (T1, T2, ..., T10)', async () => {
      const mockTables = ['T1', 'T10', 'T2', 'T3', 'T9'].map((number, idx) => ({
        id: `t-${idx}`,
        restaurantId: 'rest-1',
        number,
        name: 'Hall',
        capacity: 4,
        qrToken: `tok-${number}`,
        isActive: true,
        currentSessionId: null,
        currentSession: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const prisma = {
        restaurant: {
          findUniqueOrThrow: jest
            .fn()
            .mockResolvedValue({ slug: 'mogal-mangalam', name: 'Mogal Mangalam' }),
        },
        table: {
          findMany: jest.fn().mockResolvedValue(mockTables),
        },
      };
      const configService = {
        get: jest.fn().mockReturnValue('http://localhost:3001'),
      } as unknown as ConfigService<any, true>;

      const service = new TablesService(
        prisma as any,
        configService,
        {} as any,
        {} as any,
      );

      const result = await service.list('rest-1');
      expect(result.map((t) => t.number)).toEqual([
        'T1',
        'T2',
        'T3',
        'T9',
        'T10',
      ]);
    });
  });

  describe('downloadQrSheetPdf', () => {
    it('passes tables to QR sheet generator in serial order', async () => {
      const mockTables = ['T1', 'T10', 'T2'].map((number, idx) => ({
        id: `t-${idx}`,
        restaurantId: 'rest-1',
        number,
        name: null,
        qrToken: `tok-${number}`,
        isActive: true,
      }));

      const prisma = {
        restaurant: {
          findUniqueOrThrow: jest
            .fn()
            .mockResolvedValue({ slug: 'mogal-mangalam', name: 'Mogal Mangalam' }),
        },
        table: {
          findMany: jest.fn().mockResolvedValue(mockTables),
        },
      };
      const configService = {
        get: jest.fn().mockReturnValue('http://localhost:3001'),
      } as unknown as ConfigService<any, true>;
      const toPrintableSheetPdf = jest.fn().mockResolvedValue(Buffer.from('%PDF'));

      const service = new TablesService(
        prisma as any,
        configService,
        {} as any,
        { toPrintableSheetPdf } as any,
      );

      await service.downloadQrSheetPdf('rest-1');
      expect(toPrintableSheetPdf).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ tableNumber: 'T1' }),
          expect.objectContaining({ tableNumber: 'T2' }),
          expect.objectContaining({ tableNumber: 'T10' }),
        ]),
      );
      const passedOrder = toPrintableSheetPdf.mock.calls[0][0].map(
        (c: { tableNumber: string }) => c.tableNumber,
      );
      expect(passedOrder).toEqual(['T1', 'T2', 'T10']);
    });
  });
});
