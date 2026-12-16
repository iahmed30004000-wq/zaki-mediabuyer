/**
 * B7b · the facts of ONE ad group for the group rules (pure): its real cost per order over the window, the days since its budget or status last changed, and the budget it had before its last raise (while it is still raised).
 * The cost is the ratio of the window's sums (never an average of days), on the number the owner chose for the country (`costParams`: the OMS's orders, or the pixel's purchases × his factor). A figure that cannot be told is `null`.
 * Days are the full days up to yesterday; the day the group started is dropped (the owner's «ignore the first day»).
 */
import { addDays } from "./dates";
import type { CostParams, DayFact } from "./rulebook";
import type { GroupFacts } from "./group-rules";

/** The newest `windowDays` full days (the group's first day dropped when asked), summed. A window with fewer days than asked is judged on the days there are (the group's «days since change» gate keeps a young group out). */
export function windowOf(days: readonly DayFact[], startDay: string | null, windowDays: number, ignoreFirstDay: boolean): DayFact[] {
  const keep = days.filter((d) => !(startDay && (d.date < startDay || (ignoreFirstDay && d.date === startDay))));
  return [...keep].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-Math.max(1, windowDays));
}

/** Cost per real order, orders and spend (USD) over the window. `costPerOrder` is null with no order or no spend. */
export function costOfWindow(window: readonly DayFact[], p: CostParams): { costPerOrder: number | null; orders: number; spendUsd: number | null } {
  const spend = window.reduce((n, d) => n + d.spend, 0);
  const orders = window.reduce((n, d) => n + (p.basis === "oms" ? d.orders : d.purchases), 0);
  if (!(spend > 0)) return { costPerOrder: null, orders, spendUsd: window.length ? 0 : null };
  const cost = p.basis === "oms" ? (orders > 0 ? (spend * (1 + p.fee)) / orders : null) : orders > 0 ? (spend / orders) * p.factor : null;
  return { costPerOrder: cost, orders, spendUsd: spend * (p.basis === "oms" ? 1 + p.fee : 1) };
}

/** What an executed change of the group's budget or status looked like. */
export interface PastChange {
  at: Date;
  /** `set_budget` with its two figures, or any other change (pause / resume) with none */
  op: string;
  before?: number;
  after?: number;
  /** the change went to put the budget back (a revert) */
  revert?: boolean;
}

const DAY = 86_400_000;

/** Days (whole) since the last executed change, else since the group started; null when neither is known. */
export function daysSince(changes: readonly PastChange[], startedAt: Date | null, now: Date): number | null {
  const last = changes.reduce<Date | null>((m, c) => (m === null || c.at > m ? c.at : m), null) ?? startedAt;
  return last === null ? null : Math.floor((now.getTime() - last.getTime()) / DAY);
}

/** The budget before the last raise, while the group is still raised: the newest executed raise (a budget up) with no revert after it, and the budget now still above what it was. */
export function preRaiseOf(changes: readonly PastChange[], budgetNow: number | null): number | null {
  const sorted = [...changes].filter((c) => c.op === "set_budget" && c.before !== undefined && c.after !== undefined).sort((a, b) => a.at.getTime() - b.at.getTime());
  for (let i = sorted.length - 1; i >= 0; i--) {
    const c = sorted[i]!;
    if (c.revert || c.after! < c.before!) return null; // the newest budget change put it back (or cut it): not raised
    if (c.after! > c.before!) return budgetNow !== null && budgetNow > c.before! ? c.before! : null;
  }
  return null;
}

/** The facts the group rules read. `startDay` is the Amman day the group started. */
export function groupFactsOf(input: { days: readonly DayFact[]; startDay: string | null; windowDays: number; ignoreFirstDay: boolean; p: CostParams; budget: number | null; changes: readonly PastChange[]; startedAt: Date | null; now: Date }): GroupFacts {
  const w = windowOf(input.days, input.startDay, input.windowDays, input.ignoreFirstDay);
  const c = costOfWindow(w, input.p);
  return { costPerOrder: c.costPerOrder, orders: c.orders, spendUsd: c.spendUsd, budget: input.budget, preRaiseBudget: preRaiseOf(input.changes, input.budget), daysSinceChange: daysSince(input.changes, input.startedAt, input.now) };
}

/** The newest full day a window can hold (yesterday). */
export const lastFullDay = (todayKey: string): string => addDays(todayKey, -1);
