import { ammanKey } from "@/core/dates";
import { seriesOf, type SeriesDay } from "@/core/ads-series";
import { db } from "./db";
import { spendConverter } from "./money";

const DAYS = 14;
/** the last 14 days of one ad set (its ads' daily rows added up): the spend in dollars and the pixel's purchases. null = the ad set is not known. */
export async function loadAdSetSeries(adSetMetaId: string, now = new Date()): Promise<SeriesDay[] | null> {
  const set = await db.adSet.findUnique({ where: { metaId: adSetMetaId }, select: { ads: { select: { metaId: true }, take: 300 } } });
  if (!set) return null;
  const last = ammanKey(now);
  const since = new Date(`${last}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - (DAYS - 1));
  const ids = set.ads.map((a) => a.metaId);
  if (ids.length === 0) return seriesOf(last, DAYS, []);
  const money = await spendConverter();
  const rows = await db.insightDaily.groupBy({ by: ["objectId", "date", "currency", "source"], where: { level: "ad", objectId: { in: ids }, date: { gte: since } }, _sum: { spend: true, purchases: true } });
  return seriesOf(last, DAYS, rows.map((r) => ({ day: r.date.toISOString().slice(0, 10), spend: money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd?.toNumber() ?? null, purchases: r._sum.purchases ?? 0 })));
}
