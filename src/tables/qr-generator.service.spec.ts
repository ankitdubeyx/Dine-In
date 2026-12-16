import { QrGeneratorService } from './qr-generator.service';

describe('QrGeneratorService', () => {
  const service = new QrGeneratorService();

  it('generates a valid PNG QR buffer', async () => {
    const png = await service.toPngBuffer('https://example.com/r/spice/t/abc123');
    expect(png.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }, 15000);

  it('generates a valid single-table PDF buffer', async () => {
    const pdf = await service.toSingleTablePdf({
      restaurantName: 'Mogal Mangalam',
      tableNumber: 'T1',
      tableName: 'Window',
      qrUrl: 'https://example.com/r/spice/t/abc123',
    });
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  }, 15000);

  it('generates a multi-page printable QR sheet PDF for 7 tables', async () => {
    const cards = Array.from({ length: 7 }, (_, i) => ({
      restaurantName: 'Mogal Mangalam',
      tableNumber: `T${i + 1}`,
      tableName: null,
      qrUrl: `https://example.com/r/spice/t/tok-${i + 1}`,
    }));
    const pdf = await service.toPrintableSheetPdf(cards);
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  }, 15000);
});
