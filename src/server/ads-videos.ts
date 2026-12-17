/**
 * The two results of each video on the ads page (D356): its cost per real order since it came (the bank's lifetime count, `bank.lives`) and over the last days (the owner's number of days, from the ads' daily numbers). Reads only. A cost that cannot be worked out
 * (no orders yet, no factor typed, a currency with no rate) is null: «—», never a guess.
 */
import { lifeKey, costOf, parseLives } from "@/core/bank-page";
import { bankOf } from "@/core/bank-table";
import { ammanKey, addDays } from "@/core/dates";
import { db } from "./db";
import { spendConverter } from "./money";
import { getSetting } from "./settings";

export interface VideoCosts {
  /** since it came: the bank's whole-life cost per order, or null */
  since: number | null;
  /** over the last `days` days */
  recent: number | null;
}

export interface VideoAsk {
  /** the ad's Meta id */
  id: string;
  video: { product: string; number: number } | null;
  market: string;
}

const MAX_ADS = 1500;

export async function loadVideoCosts(asks: readonly VideoAsk[], days: number, now = new Date()): Promise<Map<string, VideoCosts>> {
  const out = new Map<string, VideoCosts>();
  const mine = asks.filter((a) => a.video).slice(0, MAX_ADS);
  if (mine.length === 0) return out;
  const [livesRaw, table] = await Promise.all([getSetting("bank.lives").catch(() => null), getSetting("bank.table").catch(() => null)]);
  const lives = parseLives(livesRaw).lives;
  const factor = bankOf(table).pixelFactor;
  for (const a of mine) out.set(a.id, { since: costOf(lives[lifeKey(a.video!.product, a.video!.number, a.market)]), recent: null });
  // no «last days» window set = no second result
  if (!factor || factor <= 0 || !(days > 0)) return out;
  const since = new Date(`${addDays(ammanKey(now), -(days - 1))}T00:00:00Z`);
  const money = await spendConverter();
  const rows = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: mine.map((a) => a.id) }, date: { gte: since } }, _sum: { spend: true, purchases: true } });
  const sums = new Map<string, { spend: number | null; purchases: number }>();
  for (const r of rows) {
    const usd = money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
    const cur = sums.get(r.objectId) ?? { spend: 0, purchases: 0 };
    cur.spend = usd === null || cur.spend === null ? null : cur.spend + usd.toNumber();
    cur.purchases += r._sum.purchases ?? 0;
    sums.set(r.objectId, cur);
  }
  for (const [id, s] of sums) {
    const orders = s.purchases / factor;
    const cur = out.get(id);
    if (cur && s.spend !== null && orders > 0) cur.recent = Math.round((s.spend / orders) * 100) / 100;
  }
  return out;
}
