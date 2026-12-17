/**
 * D369 · the ads of a bank video that has NO `V` number of its own, joined to it: first through its CREATIVE (the bank row's Drive file → the registered creative `CreativeAsset.driveFileId` → the ads that carry its code `Ad.creativeCode`),
 * and for a row with no such creative through the `V` number its NAME carries (`runsOfBankRow`). Read only; at most `MAX_VIDEOS` bank rows are looked at, in chunks (never a query per video).
 * The runs it returns are the same `AdRun` the name-joined ones are, plus the row's id (`bankId`), the ad set and the page.
 */
import { db } from "./db";
import { loadAdRuns } from "./bank-table";
import { runsOfBankRow } from "@/core/bank-link";
import { spendConverter } from "./money";
import { adCountry } from "@/core/bank-table";
import type { AdRun } from "@/core/bank-table";
import { campaignMarket } from "@/core/markets";

const MAX_VIDEOS = 5000;
const CHUNK = 1000;
const ENDED = new Set(["PAUSED", "ARCHIVED", "DELETED", "DISAPPROVED"]);

export interface CreativeRuns {
  runs: AdRun[];
  /** the bank rows (by id) that have at least one ad joined */
  linked: number;
}

/** the runs of every numberless bank video; `nameRuns` (the runs joined by a `V` number in the ad's name) are passed when the caller already read them, else they are read only if some video needs them */
export async function loadCreativeRuns(nameRuns?: readonly AdRun[]): Promise<CreativeRuns> {
  const rows = await db.videoBankItem.findMany({ where: { videoNumber: null }, select: { id: true, vName: true, productCode: true, driveFileId: true }, orderBy: { id: "asc" }, take: MAX_VIDEOS });
  if (rows.length === 0) return { runs: [], linked: 0 };
  const viaCreative = await creativeJoined(rows.filter((r) => r.driveFileId));
  const runs: AdRun[] = [...viaCreative];
  const missing = rows.filter((r) => !viaCreative.some((x) => x.bankId === r.id));
  if (missing.some((r) => /V\d/i.test(r.vName))) {
    const named = nameRuns ?? (await loadAdRuns()).runs;
    for (const r of missing) runs.push(...runsOfBankRow(r, [], named));
  }
  return { runs, linked: new Set(runs.map((r) => r.bankId)).size };
}

async function creativeJoined(rows: { id: string; productCode: string; driveFileId: string | null }[]): Promise<AdRun[]> {
  if (rows.length === 0) return [];
  const byFile = new Map<string, { id: string; product: string }[]>();
  for (const r of rows) (byFile.get(r.driveFileId!) ?? byFile.set(r.driveFileId!, []).get(r.driveFileId!)!).push({ id: r.id, product: r.productCode });
  const byCode = new Map<string, { id: string; product: string }[]>();
  const files = [...byFile.keys()];
  for (let i = 0; i < files.length; i += CHUNK) {
    const assets = await db.creativeAsset.findMany({ where: { driveFileId: { in: files.slice(i, i + CHUNK) } }, select: { crCode: true, driveFileId: true } });
    for (const a of assets) byCode.set(a.crCode, byFile.get(a.driveFileId!) ?? []);
  }
  const codes = [...byCode.keys()];
  if (codes.length === 0) return [];
  const ads: { metaId: string; name: string; status: string | null; creativeCode: string | null; startTime: Date | null; createdAt: Date; adSet: { name: string; pageCode: string | null; campaign: { name: string; parsedMarket: string | null; account: { market: string | null } } } }[] = [];
  for (let i = 0; i < codes.length; i += CHUNK) {
    ads.push(...(await db.ad.findMany({ where: { creativeCode: { in: codes.slice(i, i + CHUNK) } }, select: { metaId: true, name: true, status: true, creativeCode: true, startTime: true, createdAt: true, adSet: { select: { name: true, pageCode: true, campaign: { select: { name: true, parsedMarket: true, account: { select: { market: true } } } } } } } })));
  }
  const money = await spendConverter();
  const sums = new Map<string, { spend: number | null; purchases: number; first: number | null; last: number | null }>();
  for (let i = 0; i < ads.length; i += CHUNK) {
    const ids = ads.slice(i, i + CHUNK).map((a) => a.metaId);
    const got = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: ids } }, _sum: { spend: true, purchases: true }, _min: { date: true }, _max: { date: true } });
    for (const r of got) {
      const cur = sums.get(r.objectId) ?? { spend: 0, purchases: 0, first: null, last: null };
      const usd = money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
      cur.spend = usd === null || cur.spend === null ? null : cur.spend + usd.toNumber();
      cur.purchases += r._sum.purchases ?? 0;
      const lo = r._min?.date;
      const hi = r._max?.date;
      if (lo) cur.first = cur.first === null ? lo.getTime() : Math.min(cur.first, lo.getTime());
      if (hi) cur.last = cur.last === null ? hi.getTime() : Math.max(cur.last, hi.getTime());
      sums.set(r.objectId, cur);
    }
  }
  const runs: AdRun[] = [];
  for (const a of ads) {
    const s = sums.get(a.metaId);
    // the country is the CAMPAIGN's market (its parsed market, else its account's); only a campaign that says none falls back to the name rule («JO» in the name, else Syria)
    const market = campaignMarket(a.adSet.campaign.parsedMarket, a.adSet.campaign.account.market);
    const country = market === "SY" || market === "JO" ? market : adCountry(a.name, a.adSet.campaign.name);
    for (const b of byCode.get(a.creativeCode ?? "") ?? []) {
      runs.push({ bankId: b.id, country, product: b.product.toUpperCase(), number: 0, active: a.status === "ACTIVE", ended: ENDED.has(a.status ?? ""), spendUsd: s ? s.spend : null, purchases: s ? s.purchases : null, livedHours: s && s.first !== null && s.last !== null ? (Math.round((s.last - s.first) / 86_400_000) + 1) * 24 : null, at: (a.startTime ?? a.createdAt).getTime(), adset: a.adSet.name || null, page: a.adSet.pageCode ?? null });
    }
  }
  return runs;
}
