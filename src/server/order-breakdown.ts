/**
 * What «طلبات جديدة» is made of for a window (D359) — one read of the order system's rows for the same days and the same country the numbers use, counted by the pure `breakdownOf`. It exists so the owner can lay the site's count beside the order
 * system's own for the same days: the number of orders that came, what left the count and why, what is counted, and where the counted ones stand now.
 */
import { addDays, ammanKey, eachDay, keyMs } from "@/core/dates";
import { breakdownOf, notCountedFrom, type OrderBreakdown } from "@/core/order-count";
import { db } from "./db";
import { memo } from "./memo";
import { getSetting } from "./settings";

export interface OrderBreakdownView extends OrderBreakdown {
  from: string;
  to: string;
  days: number;
  /** orders the order system marked fake: out of every number already */
  fake: number;
}

/** kept for a minute, and dropped with the rest of the numbers (`forget("numbers:")`): the page asks again on every render */
export const loadOrderBreakdown = (w: { from: string; to: string }, market: string | null): Promise<OrderBreakdownView> => memo(`numbers:breakdown:${w.from}:${w.to}:${market ?? "all"}`, 60_000, () => breakdownRead(w, market));

async function breakdownRead(w: { from: string; to: string }, market: string | null): Promise<OrderBreakdownView> {
  const span = { gte: new Date(keyMs(w.from) - 3 * 3_600_000), lt: new Date(keyMs(addDays(w.to, 1)) - 3 * 3_600_000) };
  const where = { createdAtOms: span, ...(market ? { market } : {}) };
  const [rows, fake, notCounted] = await Promise.all([
    db.attributedOrder.findMany({ where: { ...where, isFake: false }, select: { createdAtOms: true, status: true, rejectionReason: true, method: true } }),
    db.attributedOrder.count({ where: { ...where, isFake: true } }),
    getSetting("numbers.not_counted").then(notCountedFrom),
  ]);
  const days = eachDay(w.from, w.to);
  const b = breakdownOf(rows.map((o) => ({ day: ammanKey(o.createdAtOms), status: o.status, rejectionReason: o.rejectionReason, method: o.method })), notCounted, days);
  return { ...b, from: w.from, to: w.to, days: days.length, fake };
}
