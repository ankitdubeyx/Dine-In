/**
 * Normalizes and validates Indian mobile phone numbers into E.164 format (+91XXXXXXXXXX).
 * Accepts:
 *  - +91XXXXXXXXXX
 *  - 91XXXXXXXXXX
 *  - 0XXXXXXXXXX
 *  - XXXXXXXXXX (10-digit starting with 6-9)
 * Strips spaces, hyphens, and parentheses before validation.
 */
const INDIAN_MOBILE_E164_REGEX = /^\+91[6-9]\d{9}$/;

export function normalizeIndianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');

  let candidate: string;
  if (cleaned.startsWith('+')) {
    candidate = cleaned;
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    candidate = `+${cleaned}`;
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    candidate = `+91${cleaned.slice(1)}`;
  } else if (/^[6-9]\d{9}$/.test(cleaned)) {
    candidate = `+91${cleaned}`;
  } else {
    return null;
  }

  return INDIAN_MOBILE_E164_REGEX.test(candidate) ? candidate : null;
}

export function isValidIndianPhoneE164(phone: string): boolean {
  return INDIAN_MOBILE_E164_REGEX.test(phone);
}
