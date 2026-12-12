import {
  formatInvoiceNumber,
  getIndianFinancialYear,
} from './invoice-number.util';

describe('invoice-number.util', () => {
  it('computes Indian FY in Asia/Kolkata timezone across March/April boundary', () => {
    // March 31, 2027 12:00 UTC = March 31, 2027 17:30 IST -> FY 2026-27
    expect(getIndianFinancialYear(new Date('2027-03-31T12:00:00Z'))).toBe('2026-27');

    // March 31, 2027 20:00 UTC = April 1, 2027 01:30 IST -> FY 2027-28
    expect(getIndianFinancialYear(new Date('2027-03-31T20:00:00Z'))).toBe('2027-28');

    // Dec 12, 2026 IST -> FY 2026-27
    expect(getIndianFinancialYear(new Date('2026-12-12T10:00:00Z'))).toBe('2026-27');
  });

  it('formats sequential zero-padded invoice numbers', () => {
    expect(formatInvoiceNumber('2026-27', 1)).toBe('2026-27/0001');
    expect(formatInvoiceNumber('2026-27', 42)).toBe('2026-27/0042');
    expect(formatInvoiceNumber('2026-27', 10025)).toBe('2026-27/10025');
  });
});
