import { CouponType } from '@prisma/client';
import { calculateBillTotals } from './billing-calculator';

describe('calculateBillTotals', () => {
  it('calculates tax-exclusive GST with 50/50 CGST/SGST split and whole-rupee rounding', () => {
    // 200 INR exclusive, 10% discount -> 180 INR, 5% service charge -> 9 INR,
    // GST 5% on (180 + 9 = 189) = 9.45 -> total 198.45 -> rounds to 198.00 (-0.45)
    const res = calculateBillTotals({
      lines: [{ lineTotalPaise: 20000, gstRate: 5 }],
      pricesIncludeTax: false,
      defaultGstRate: 5,
      serviceChargeEnabled: true,
      serviceChargePercent: 5,
      discount: { type: CouponType.percent, value: 10 },
    });

    expect(res.subtotalPaise).toBe(20000);
    expect(res.discountPaise).toBe(2000);
    expect(res.serviceChargePaise).toBe(900);
    expect(res.cgstPaise + res.sgstPaise).toBe(945);
    expect(res.roundOffPaise).toBe(-45);
    expect(res.totalPaise).toBe(19800);
    expect(
      res.subtotalPaise -
        res.discountPaise +
        res.serviceChargePaise +
        res.cgstPaise +
        res.sgstPaise +
        res.roundOffPaise,
    ).toBe(res.totalPaise);
  });

  it('extracts GST cleanly in tax-inclusive mode', () => {
    // 105 INR inclusive at 5% GST -> 100 INR taxable + 2.50 CGST + 2.50 SGST = 105 INR
    const res = calculateBillTotals({
      lines: [{ lineTotalPaise: 10500, gstRate: 5 }],
      pricesIncludeTax: true,
      defaultGstRate: 5,
      serviceChargeEnabled: false,
      serviceChargePercent: 0,
    });

    expect(res.subtotalPaise).toBe(10000);
    expect(res.cgstPaise).toBe(250);
    expect(res.sgstPaise).toBe(250);
    expect(res.roundOffPaise).toBe(0);
    expect(res.totalPaise).toBe(10500);
  });

  it('allocates flat discount proportionally across mixed GST slabs before tax', () => {
    // 100 INR @ 5% GST + 100 INR @ 18% GST = 200 INR menu total; 20 INR flat discount -> 10 INR off each
    // Taxable: 90 @ 5% (4.50) + 90 @ 18% (16.20) = 20.70 GST -> total 200.70 -> rounds to 201.00 (+0.30)
    const res = calculateBillTotals({
      lines: [
        { lineTotalPaise: 10000, gstRate: 5 },
        { lineTotalPaise: 10000, gstRate: 18 },
      ],
      pricesIncludeTax: false,
      defaultGstRate: 5,
      serviceChargeEnabled: false,
      serviceChargePercent: 0,
      discount: { type: CouponType.flat, value: 20 },
    });

    expect(res.subtotalPaise).toBe(20000);
    expect(res.discountPaise).toBe(2000);
    expect(res.cgstPaise + res.sgstPaise).toBe(2070);
    expect(res.totalPaise).toBe(20100);
    expect(res.roundOffPaise).toBe(30);
  });

  it('returns zeroes when billable lines are empty', () => {
    const res = calculateBillTotals({
      lines: [],
      pricesIncludeTax: false,
      defaultGstRate: 5,
      serviceChargeEnabled: true,
      serviceChargePercent: 5,
      discount: { type: CouponType.flat, value: 50 },
    });

    expect(res.totalPaise).toBe(0);
    expect(res.cgstPaise).toBe(0);
  });
});
