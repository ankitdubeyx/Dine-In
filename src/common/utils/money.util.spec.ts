import { paiseToRupees, rupeesToPaise } from './money.util';

describe('money.util', () => {
  it('converts rupees to integer paise without float drift', () => {
    expect(rupeesToPaise(0)).toBe(0);
    expect(rupeesToPaise(249.5)).toBe(24950);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(paiseToRupees(1999)).toBe(19.99);
  });

  it('rejects negative or non-finite values', () => {
    expect(() => rupeesToPaise(-1)).toThrow();
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
  });
});
