/**
 * B6 · the successes of the bank, read as numbers (pure). A success is a video that finished its ads with a cost per real order at or under the owner's limit (B5, `judgeRun`) AND made at least `successMinSales` real orders over its whole run
 * (the owner's «أكتر من 200 مبيعة»; his number is `bank.flow`, null = no such condition). This file only counts: per product and country how many succeeded, how much they sold, at what cost, for how long, which maker made them, and which ones were best.
 * It never writes and never asks anything: the screen offers «اطلب سيناريو شبهو» per success, which goes through the ordinary video-request door. A figure that cannot be told is `null`, never 0.
 */
import type { AdRun } from "./bank-table";

export interface SuccessRow {
  id: string;
  /** the video's name in the bank */
  name: string;
  product: string;
  country: string | null;
  /** muse · shabab · test… as read from the name; null when unknown */
  maker: string | null;
  /** real orders over its whole run (pixel purchases ÷ the owner's pixel factor); null = cannot be told */
  orders: number | null;
  spendUsd: number | null;
  /** how many hours its ads ran, over its whole run; null = unknown */
  hours: number | null;
}

/** The real orders and the spend of ONE video: summed over every ad it ran in (the hours are ad-hours: two ads that ran together count twice). A number missing in any run makes the total «unknown», never a smaller sum. */
export function lifetimeOf(runs: readonly AdRun[], pixelFactor: number | null): { orders: number | null; spendUsd: number | null; hours: number | null } {
  if (runs.length === 0) return { orders: null, spendUsd: null, hours: null };
  let purchases: number | null = 0;
  let real: number | null = 0;
  let spend: number | null = 0;
  let hours: number | null = 0;
  for (const r of runs) {
    purchases = purchases === null || r.purchases === null ? null : purchases + r.purchases;
    real = real === null || r.realOrders === null || r.realOrders === undefined ? null : real + r.realOrders;
    spend = spend === null || r.spendUsd === null ? null : spend + r.spendUsd;
    hours = hours === null || r.livedHours === null || r.livedHours === undefined ? null : hours + r.livedHours;
  }
  // the OMS's own count of the video's orders wins; without it the pixel's purchases ÷ the owner's factor (never zero, never a guess)
  return { orders: real !== null ? real : purchases === null || pixelFactor === null || !(pixelFactor > 0) ? null : purchases / pixelFactor, spendUsd: spend, hours };
}

/** The video made enough real orders: with no minimum typed there is no such condition; an unknown figure is NOT enough (nothing is called a success on a guess). */
export function enoughSales(orders: number | null, minSales: number | null): boolean {
  if (minSales === null) return true;
  return orders !== null && orders >= minSales;
}

export interface SuccessGroup {
  product: string;
  country: string | null;
  count: number;
  /** real orders of the videos whose figure is known, and how many of them are */
  orders: number;
  /** spend ÷ real orders over the videos where both are known; null when there is none */
  costPerOrder: number | null;
  /** the average hours of the videos whose figure is known; null = none */
  avgHours: number | null;
  /** how many successes each maker has (the maker the name carries; «—» when it carries none) */
  makers: Record<string, number>;
  /** the best three by real orders, then by the lower cost, then by name (so the order never depends on the input's) */
  best: SuccessRow[];
}

export const BEST_PER_GROUP = 3;

const costOf = (r: SuccessRow): number | null => (r.orders !== null && r.orders > 0 && r.spendUsd !== null ? r.spendUsd / r.orders : null);

/** Groups the successes by product and country. The same input in any order gives the same answer. */
export function analyseSuccesses(rows: readonly SuccessRow[]): SuccessGroup[] {
  const by = new Map<string, SuccessRow[]>();
  for (const r of rows) {
    const k = `${r.product.toUpperCase()}|${r.country?.toUpperCase() ?? ""}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const out: SuccessGroup[] = [];
  for (const [k, list] of by) {
    const [product, country] = k.split("|") as [string, string];
    let orders = 0;
    let costOrders = 0;
    let costSpend = 0;
    let costN = 0;
    let hoursSum = 0;
    let hoursN = 0;
    const makers: Record<string, number> = {};
    for (const r of list) {
      if (r.orders !== null) orders += r.orders;
      if (r.orders !== null && r.orders > 0 && r.spendUsd !== null) {
        costOrders += r.orders;
        costSpend += r.spendUsd;
        costN++;
      }
      if (r.hours !== null) {
        hoursSum += r.hours;
        hoursN++;
      }
      const m = r.maker ?? "—";
      makers[m] = (makers[m] ?? 0) + 1;
    }
    const best = [...list].sort((a, b) => (b.orders ?? -1) - (a.orders ?? -1) || (costOf(a) ?? Infinity) - (costOf(b) ?? Infinity) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).slice(0, BEST_PER_GROUP);
    out.push({ product, country: country || null, count: list.length, orders, costPerOrder: costN > 0 ? costSpend / costOrders : null, avgHours: hoursN > 0 ? hoursSum / hoursN : null, makers, best });
  }
  return out.sort((a, b) => b.count - a.count || (a.product < b.product ? -1 : a.product > b.product ? 1 : 0) || String(a.country).localeCompare(String(b.country)));
}
