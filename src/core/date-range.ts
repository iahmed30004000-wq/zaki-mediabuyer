/**
 * THE CALENDAR «من – لـ» that every screen shares (D347, the owner's 16/12): two days in the address (`from`, `to`, YYYY-MM-DD) and the four shortcuts (today · yesterday · 7 days · 30 days).
 * Pure: the day «today» is a parameter (the caller reads the clock), so a screen never draws a clock.
 */
export const RANGE_SHORTCUTS = ["today", "yesterday", "7d", "30d"] as const;
export type RangeShortcut = (typeof RANGE_SHORTCUTS)[number];
export const RANGE_SHORTCUT_AR: Record<RangeShortcut, string> = { today: "اليوم", yesterday: "أمس", "7d": "7 أيام", "30d": "30 يوم" };

export interface DateRange {
  /** YYYY-MM-DD or null (no lower end) */
  from: string | null;
  to: string | null;
}
export const NO_RANGE: DateRange = { from: null, to: null };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** a real calendar day (2026-02-31 is not one) */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** the range of a shortcut, counted back from `today` (a «7 days» range holds today and the six before it) */
export function rangeOf(s: RangeShortcut, today: string): DateRange {
  if (s === "today") return { from: today, to: today };
  if (s === "yesterday") return { from: addDays(today, -1), to: addDays(today, -1) };
  return { from: addDays(today, s === "7d" ? -6 : -29), to: today };
}

/** the range as the address says it: a day that is not a real day is dropped, and two days the wrong way round are swapped (never an empty answer from a typo) */
export function parseRange(q: { from?: string; to?: string }): DateRange {
  let from = isDay(q.from) ? q.from : null;
  let to = isDay(q.to) ? q.to : null;
  if (from && to && from > to) [from, to] = [to, from];
  return { from, to };
}

export const inRange = (day: string | null | undefined, r: DateRange): boolean => {
  if (!r.from && !r.to) return true;
  if (!day) return false;
  return (!r.from || day >= r.from) && (!r.to || day <= r.to);
};

/** which shortcut the range is exactly, or null */
export function shortcutOf(r: DateRange, today: string): RangeShortcut | null {
  return RANGE_SHORTCUTS.find((s) => {
    const x = rangeOf(s, today);
    return x.from === r.from && x.to === r.to;
  }) ?? null;
}

/** «16/12/2026» from the day in the file name (null when there is none): plain digits, the way the owner writes a date */
export function dayWords(day: string | null): string | null {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

