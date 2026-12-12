import { signBillPdfParams, verifyBillPdfSignature } from './bill-signing.util';

describe('bill-signing.util', () => {
  const secret = 'super-secret-signing-key-32-chars!!';

  it('verifies valid unexpired signature and rejects tampered or expired links', () => {
    const exp = 1800000000;
    const sig = signBillPdfParams('bill-1', exp, secret);

    expect(verifyBillPdfSignature('bill-1', exp, sig, secret, exp - 10)).toBe(true);
    expect(verifyBillPdfSignature('bill-1', exp, sig, secret, exp + 1)).toBe(false);
    expect(verifyBillPdfSignature('bill-2', exp, sig, secret, exp - 10)).toBe(false);
    expect(verifyBillPdfSignature('bill-1', exp, 'bad-sig', secret, exp - 10)).toBe(false);
  });
});
