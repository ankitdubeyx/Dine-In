const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseHhMmToMinutes(hhmm: string): number {
  const match = HH_MM_REGEX.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid HH:MM time string: ${hhmm}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getIstMinutesOfDay(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';
  const hour = Number(hourPart) % 24;
  const minute = Number(minutePart);
  return hour * 60 + minute;
}

export function getIstDayOfWeek(date: Date = new Date()): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
  }).format(date);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekday] ?? 0;
}

/**
 * Checks whether `now` (in Asia/Kolkata IST) falls within [from, to].
 * Supports overnight windows such as from="22:00", to="02:00".
 * If either bound is missing, treats as open-ended on that side (or always open if both missing).
 */
export function isWithinIstTimeWindow(
  from?: string | null,
  to?: string | null,
  now: Date = new Date(),
): boolean {
  if (!from && !to) {
    return true;
  }

  const current = getIstMinutesOfDay(now);

  if (from && !to) {
    return current >= parseHhMmToMinutes(from);
  }
  if (!from && to) {
    return current <= parseHhMmToMinutes(to);
  }

  const start = parseHhMmToMinutes(from!);
  const end = parseHhMmToMinutes(to!);

  if (start <= end) {
    return current >= start && current <= end;
  }

  // Overnight window (e.g. 22:00 -> 02:00)
  return current >= start || current <= end;
}
