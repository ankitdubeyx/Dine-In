import { getIstDayOfWeek, isWithinIstTimeWindow } from './time.util';

describe('time.util (Asia/Kolkata)', () => {
  it('returns true when no window is specified', () => {
    expect(isWithinIstTimeWindow(null, null, new Date('2026-12-12T10:00:00Z'))).toBe(true);
  });

  it('evaluates same-day IST windows accurately', () => {
    // 06:00 UTC = 11:30 IST
    const ist1130 = new Date('2026-12-12T06:00:00Z');
    // 13:00 UTC = 18:30 IST
    const ist1830 = new Date('2026-12-12T13:00:00Z');

    expect(isWithinIstTimeWindow('08:00', '12:00', ist1130)).toBe(true);
    expect(isWithinIstTimeWindow('08:00', '12:00', ist1830)).toBe(false);
  });

  it('evaluates overnight IST windows accurately', () => {
    // 18:00 UTC = 23:30 IST
    const ist2330 = new Date('2026-12-12T18:00:00Z');
    // 19:30 UTC = 01:00 IST next day
    const ist0100 = new Date('2026-12-12T19:30:00Z');
    // 09:30 UTC = 15:00 IST
    const ist1500 = new Date('2026-12-12T09:30:00Z');

    expect(isWithinIstTimeWindow('22:00', '02:00', ist2330)).toBe(true);
    expect(isWithinIstTimeWindow('22:00', '02:00', ist0100)).toBe(true);
    expect(isWithinIstTimeWindow('22:00', '02:00', ist1500)).toBe(false);
  });

  it('computes IST weekday correctly across UTC midnight boundary', () => {
    // 2026-12-12 is Saturday; 20:00 UTC on Sat = 01:30 IST on Sunday (0)
    const istSundayEarly = new Date('2026-12-12T20:00:00Z');
    expect(getIstDayOfWeek(istSundayEarly)).toBe(0);
  });
});
