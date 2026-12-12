import { createHmac, timingSafeEqual } from 'node:crypto';

export function signBillPdfParams(
  billId: string,
  expiresUnixSeconds: number,
  secret: string,
): string {
  return createHmac('sha256', secret)
    .update(`${billId}:${expiresUnixSeconds}`)
    .digest('hex');
}

export function verifyBillPdfSignature(
  billId: string,
  expiresUnixSeconds: number,
  signature: string,
  secret: string,
  nowUnixSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!Number.isFinite(expiresUnixSeconds) || expiresUnixSeconds < nowUnixSeconds) {
    return false;
  }
  const expected = signBillPdfParams(billId, expiresUnixSeconds, secret);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}
