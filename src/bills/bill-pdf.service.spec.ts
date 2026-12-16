import { BillPdfService } from './bill-pdf.service';

describe('BillPdfService', () => {
  it('renders a valid PDF tax invoice buffer', async () => {
    const service = new BillPdfService();
    const pdf = await service.generate({
      restaurantName: 'Mogal Mangalam',
      address: '12 MG Road, Bengaluru',
      gstin: '29ABCDE1234F1Z5',
      fssaiNumber: '11223344556677',
      phone: '+919876543210',
      invoiceNumber: '2026-27/0001',
      status: 'paid',
      tableLabel: 'T1',
      issuedAt: new Date('2026-12-12T15:00:00Z'),
      pricesIncludeTax: false,
      lines: [
        {
          itemName: 'Paneer Tikka',
          variantName: 'Full',
          addonNames: ['Extra Chutney'],
          quantity: 2,
          unitPricePaise: 30000,
          lineTotalPaise: 60000,
          gstRate: 5,
        },
      ],
      subtotalPaise: 60000,
      discountPaise: 0,
      discountReason: null,
      serviceChargePaise: 0,
      cgstPaise: 1500,
      sgstPaise: 1500,
      roundOffPaise: 0,
      totalPaise: 63000,
      payments: [
        {
          method: 'upi',
          amountPaise: 63000,
          reference: 'UPI/123456',
          paidAt: new Date('2026-12-12T15:05:00Z'),
        },
      ],
    });

    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(800);
  });
});
