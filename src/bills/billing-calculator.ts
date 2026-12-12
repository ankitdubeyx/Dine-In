import { CouponType } from '@prisma/client';
import { rupeesToPaise } from '../common/utils/money.util';

export interface BillableLineInput {
  lineTotalPaise: number;
  gstRate: number;
}

export interface BillDiscountInput {
  type: CouponType;
  value: number; // percent (0-100) or flat INR rupees
}

export interface BillCalculationInput {
  lines: BillableLineInput[];
  pricesIncludeTax: boolean;
  defaultGstRate: number;
  serviceChargeEnabled: boolean;
  serviceChargePercent: number;
  discount?: BillDiscountInput | null;
}

export interface BillCalculationResult {
  menuTotalPaise: number;
  subtotalPaise: number;
  grossDiscountPaise: number;
  discountPaise: number;
  serviceChargePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
}

export function calculateBillTotals(
  input: BillCalculationInput,
): BillCalculationResult {
  const menuTotalPaise = input.lines.reduce(
    (sum, line) => sum + Math.max(0, line.lineTotalPaise),
    0,
  );

  if (menuTotalPaise === 0) {
    return {
      menuTotalPaise: 0,
      subtotalPaise: 0,
      grossDiscountPaise: 0,
      discountPaise: 0,
      serviceChargePaise: 0,
      cgstPaise: 0,
      sgstPaise: 0,
      roundOffPaise: 0,
      totalPaise: 0,
    };
  }

  let grossDiscountPaise = 0;
  if (input.discount) {
    if (input.discount.type === CouponType.percent) {
      const clampedPct = Math.max(0, Math.min(100, input.discount.value));
      grossDiscountPaise = Math.round((menuTotalPaise * clampedPct) / 100);
    } else {
      grossDiscountPaise = Math.min(
        menuTotalPaise,
        rupeesToPaise(Math.max(0, input.discount.value)),
      );
    }
  }

  const lineDiscounts = allocateProportional(
    input.lines.map((l) => Math.max(0, l.lineTotalPaise)),
    grossDiscountPaise,
  );

  let taxableBeforeDiscountSum = 0;
  let taxableAfterDiscountSum = 0;
  let itemsTaxExact = 0;

  input.lines.forEach((line, idx) => {
    const gross = Math.max(0, line.lineTotalPaise);
    const lineDiscount = lineDiscounts[idx];
    const discountedGross = Math.max(0, gross - lineDiscount);
    const rate = Math.max(0, line.gstRate);

    if (input.pricesIncludeTax) {
      const divisor = 1 + rate / 100;
      const beforeTaxable = gross / divisor;
      const afterTaxable = discountedGross / divisor;
      taxableBeforeDiscountSum += beforeTaxable;
      taxableAfterDiscountSum += afterTaxable;
      itemsTaxExact += discountedGross - afterTaxable;
    } else {
      taxableBeforeDiscountSum += gross;
      taxableAfterDiscountSum += discountedGross;
      itemsTaxExact += discountedGross * (rate / 100);
    }
  });

  const subtotalPaise = Math.round(taxableBeforeDiscountSum);
  const taxableAfterDiscountPaise = Math.round(taxableAfterDiscountSum);
  const discountPaise = Math.max(0, subtotalPaise - taxableAfterDiscountPaise);

  const serviceChargePaise =
    input.serviceChargeEnabled && input.serviceChargePercent > 0
      ? Math.round(
          (taxableAfterDiscountPaise * input.serviceChargePercent) / 100,
        )
      : 0;

  const serviceChargeTaxExact =
    serviceChargePaise * (Math.max(0, input.defaultGstRate) / 100);

  const totalGstPaise = Math.round(itemsTaxExact + serviceChargeTaxExact);
  const cgstPaise = Math.floor(totalGstPaise / 2);
  const sgstPaise = totalGstPaise - cgstPaise;

  const exactTotalPaise =
    subtotalPaise - discountPaise + serviceChargePaise + cgstPaise + sgstPaise;

  // Round final payable total to nearest whole rupee (100 paise)
  const totalPaise = Math.round(exactTotalPaise / 100) * 100;
  const roundOffPaise = totalPaise - exactTotalPaise;

  return {
    menuTotalPaise,
    subtotalPaise,
    grossDiscountPaise,
    discountPaise,
    serviceChargePaise,
    cgstPaise,
    sgstPaise,
    roundOffPaise,
    totalPaise,
  };
}

function allocateProportional(weights: number[], total: number): number[] {
  if (total <= 0 || weights.length === 0) {
    return weights.map(() => 0);
  }
  const sumWeights = weights.reduce((a, b) => a + b, 0);
  if (sumWeights <= 0) {
    return weights.map(() => 0);
  }

  const exacts = weights.map((w) => (total * w) / sumWeights);
  const floors = exacts.map((e) => Math.floor(e));
  let remainder = total - floors.reduce((a, b) => a + b, 0);

  const ranked = exacts
    .map((e, idx) => ({ idx, frac: e - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < ranked.length && remainder > 0; i += 1) {
    floors[ranked[i].idx] += 1;
    remainder -= 1;
  }

  return floors;
}
