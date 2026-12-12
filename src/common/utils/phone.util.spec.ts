import { isValidIndianPhoneE164, normalizeIndianPhone } from './phone.util';

describe('phone.util', () => {
  it('normalizes valid 10-digit, 0-prefixed, 91-prefixed, and +91 Indian numbers', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('919876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('(+91) 61234 56789')).toBe('+916123456789');
  });

  it('rejects invalid numbers and non-Indian numbers', () => {
    expect(normalizeIndianPhone('5123456789')).toBeNull();
    expect(normalizeIndianPhone('987654321')).toBeNull();
    expect(normalizeIndianPhone('+14155552671')).toBeNull();
    expect(normalizeIndianPhone('not-a-phone')).toBeNull();
  });

  it('validates strict E.164 Indian mobile format', () => {
    expect(isValidIndianPhoneE164('+919876543210')).toBe(true);
    expect(isValidIndianPhoneE164('9876543210')).toBe(false);
    expect(isValidIndianPhoneE164('+915876543210')).toBe(false);
  });
});
