/**
 * WHAT COUNTS AS A «NEW ORDER» (D359, the owner's check 17/12: «814 طلب باليوم» with 126 confirmed was not believable) — pure.
 *
 * The order system sends every order that came in, whatever became of it. Some of them are not a second customer: an order the system cancelled as a copy of another (`DUPLICATE_ORDER`) is the same person asking twice, and counting it makes
 * the cost of a new order look small and the confirmation rate look bad. WHICH reasons leave the count is the owner's setting (`numbers.not_counted`, starting with the duplicate); nothing is hard-wired here beyond that starting list.
 * Only a CANCELLED order with such a reason leaves: a duplicate that was never cancelled, a fake order (already out), or any other refusal still counts, as before.
 *
 * `breakdownOf` also says what the number is made of — by state, by what was left out, by who wrote the row — so the owner can see in one table what 814 means, and compare it with the order system's own count for the same days.
 */
import { REASON_CODE_RE } from "./rejection";

/** the starting list: what the OMS cancels as a copy of another order */
export const DEFAULT_NOT_COUNTED: readonly string[] = ["DUPLICATE_ORDER"];

/** the stored value → the set of codes that leave the count (anything that is not a list of codes is the starting list; an empty list is a real choice: count everything) */
export function notCountedFrom(raw: unknown): Set<string> {
  if (!Array.isArray(raw)) return new Set(DEFAULT_NOT_COUNTED);
  return new Set(raw.filter((x): x is string => typeof x === "string" && REASON_CODE_RE.test(x)).slice(0, 30));
}

export interface CountableOrder {
  status: string;
  rejectionReason: string | null;
}

/** a cancelled order whose reason the owner said is not a new customer */
export const leavesTheCount = (o: CountableOrder, notCounted: ReadonlySet<string>): boolean => o.status === "canceled" && !!o.rejectionReason && notCounted.has(o.rejectionReason);

export interface OrderBreakdown {
  /** every order the system sent for the window (fake ones are already out) */
  came: number;
  /** what the site counts as «طلبات جديدة» */
  counted: number;
  /** what left the count, by the reason's code */
  left: { code: string; count: number }[];
  /** the counted orders by where they stand now */
  byState: { new: number; confirmed: number; shipped: number; delivered: number; returned: number; canceled: number };
  /** counted orders written by the site itself from a tally Claude pushed (method «mcp»), not by the order system */
  pushed: number;
  /** the counted orders of each day, oldest first (`day` is an Amman date) */
  perDay: { day: string; counted: number }[];
}

export interface BreakdownRow extends CountableOrder {
  day: string;
  method: string;
}

/** `rows` are the window's orders; `days` the window's every day (so a day with none is a 0, not a gap) */
export function breakdownOf(rows: readonly BreakdownRow[], notCounted: ReadonlySet<string>, days: readonly string[]): OrderBreakdown {
  const byState = { new: 0, confirmed: 0, shipped: 0, delivered: 0, returned: 0, canceled: 0 };
  const left = new Map<string, number>();
  const perDay = new Map<string, number>(days.map((d) => [d, 0]));
  let counted = 0;
  let pushed = 0;
  for (const o of rows) {
    if (leavesTheCount(o, notCounted)) {
      left.set(o.rejectionReason!, (left.get(o.rejectionReason!) ?? 0) + 1);
      continue;
    }
    counted++;
    if (o.method === "mcp") pushed++;
    if (o.status in byState) byState[o.status as keyof typeof byState]++;
    if (perDay.has(o.day)) perDay.set(o.day, (perDay.get(o.day) ?? 0) + 1);
  }
  return {
    came: rows.length,
    counted,
    left: [...left].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count),
    byState,
    pushed,
    perDay: [...perDay].map(([day, n]) => ({ day, counted: n })),
  };
}
