/**
 * Meta's spend per campaign, day and level — what the numbers read (D201). Before, `InsightDaily` was grouped per OBJECT (every ad of every day: ~100k rows for two months, 1–2 s of the process's time and ~200 MB of memory on EACH
 * read) and the code then looked each ad up to find its campaign. The same grouping is now done by the database, one step further: per campaign (an object the structure does not know keeps its own id, exactly as the lookup
 * left it). The sums are the same sums — only fewer, bigger rows. In tests (a fake database with no SQL) the old grouping is used.
 */
import { Prisma } from "@prisma/client";
import { db } from "./db";

export interface SpendRow {
  level: string;
  date: Date;
  /** the campaign's Meta id (or the object's own id when the structure does not know it) */
  objectId: string;
  currency: string | null;
  source: string;
  _sum: { spend: Prisma.Decimal | null; impressions: number | null; linkClicks: number | null; purchases: number | null };
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function readSpendRows(gte: Date, lte: Date): Promise<SpendRow[]> {
  if (process.env.VITEST) {
    return (await db.insightDaily.groupBy({ by: ["level", "date", "objectId", "currency", "source"], where: { date: { gte, lte } }, _sum: { spend: true, impressions: true, linkClicks: true, purchases: true } })) as unknown as SpendRow[];
  }
  const rows = await db.$queryRaw<{ level: string; date: Date; objectId: string; currency: string | null; source: string; spend: Prisma.Decimal | null; impressions: unknown; linkClicks: unknown; purchases: unknown }[]>`
    WITH amap AS (
      SELECT a."metaId" AS mid, c."metaId" AS cid FROM "Ad" a JOIN "AdSet" s ON s.id = a."adSetId" JOIN "Campaign" c ON c.id = s."campaignId"
    ), smap AS (
      SELECT s."metaId" AS mid, c."metaId" AS cid FROM "AdSet" s JOIN "Campaign" c ON c.id = s."campaignId"
    )
    SELECT i.level, i.date, COALESCE(am.cid, sm.cid, i."objectId") AS "objectId", i.currency, i.source,
           SUM(i.spend) AS spend, SUM(i.impressions) AS impressions, SUM(i."linkClicks") AS "linkClicks", SUM(i.purchases) AS purchases
    FROM "InsightDaily" i
    LEFT JOIN amap am ON am.mid = i."objectId"
    LEFT JOIN smap sm ON sm.mid = i."objectId"
    WHERE i.date >= ${gte}::date AND i.date <= ${lte}::date
    GROUP BY i.level, i.date, COALESCE(am.cid, sm.cid, i."objectId"), i.currency, i.source`;
  return rows.map((r) => ({ level: r.level, date: r.date, objectId: r.objectId, currency: r.currency, source: r.source, _sum: { spend: r.spend, impressions: num(r.impressions), linkClicks: num(r.linkClicks), purchases: num(r.purchases) } }));
}
