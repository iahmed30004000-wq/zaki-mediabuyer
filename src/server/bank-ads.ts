/**
 * What the ads add to a bank card (D347): the ad set and page of its latest ad, the day its first ad began, and its cost per order over the last seven days. Reads the ads and their daily numbers only — nothing is written.
 * The pixel's purchases are turned into orders by the owner's factor; with no factor typed, or a day with no order, that day is «no number» (null), never a made-up zero.
 */
import { db } from "./db";
import { memo } from "./memo";
import { spendConverter } from "./money";
import { adCountry, adVideo } from "@/core/bank-table";
import { lifeKey } from "@/core/bank-page";
import { derivedCountry } from "@/core/bank-link";
import { loadCreativeRuns } from "./bank-links";

export interface AdFacts {
  adset: string | null;
  page: string | null;
  firstRunDay: string | null;
  /** seven days, oldest first */
  trend: (number | null)[];
  /** the country of its ads' campaigns when they all agree (only for a video joined through its creative) */
  country?: string | null;
}

const MAX_ADS = 20_000;
const CHUNK = 2000;
const DAYS = 7;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** the ads' side of the cards is the same for every filter the owner presses, so it is kept for a few minutes (one read shared by the requests that ask while it runs) */
const FACTS_TTL_MS = 5 * 60_000;
export const loadAdFacts = (now: Date, pixelFactor: number | null): Promise<Map<string, AdFacts>> => memo(`bank:ad-facts:${pixelFactor ?? "none"}:${now.toISOString().slice(0, 10)}`, FACTS_TTL_MS, () => readAdFacts(now, pixelFactor));

async function readAdFacts(now: Date, pixelFactor: number | null): Promise<Map<string, AdFacts>> {
  const ads = await db.ad.findMany({
    where: { name: { contains: "_V", mode: "insensitive" } },
    select: { metaId: true, name: true, startTime: true, createdAt: true, adSet: { select: { name: true, pageCode: true, campaign: { select: { name: true } } } } },
    // the newest ads are the ones a card reads its ad set, page and trend from: a bigger account cuts the oldest, never the newest
    orderBy: { createdAt: "desc" },
    take: MAX_ADS + 1,
  });
  const mine = ads.slice(0, MAX_ADS).flatMap((a) => {
    const v = adVideo(a.name);
    return v ? [{ a, key: lifeKey(v.product, v.number, adCountry(a.name, a.adSet.campaign.name)) }] : [];
  });
  const byAd = new Map(mine.map((m) => [m.a.metaId, m.key]));
  const out = new Map<string, AdFacts & { latest: number }>();
  for (const { a, key } of mine) {
    const at = (a.startTime ?? a.createdAt).getTime();
    const cur = out.get(key) ?? { adset: null, page: null, firstRunDay: null, trend: Array(DAYS).fill(null) as (number | null)[], latest: -1 };
    if (at > cur.latest) {
      cur.latest = at;
      cur.adset = a.adSet.name || null;
      cur.page = a.adSet.pageCode ?? null;
    }
    const day = dayOf(new Date(at));
    if (cur.firstRunDay === null || day < cur.firstRunDay) cur.firstRunDay = day;
    out.set(key, cur);
  }
  if (pixelFactor && pixelFactor > 0 && byAd.size > 0) {
    const days = Array.from({ length: DAYS }, (_, i) => dayOf(new Date(now.getTime() - (DAYS - 1 - i) * 86_400_000)));
    const since = new Date(`${days[0]}T00:00:00Z`);
    const money = await spendConverter();
    const sums = new Map<string, { spend: number | null; purchases: number }>();
    const ids = [...byAd.keys()];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const rows = await db.insightDaily.groupBy({ by: ["objectId", "date", "currency", "source"], where: { level: "ad", objectId: { in: ids.slice(i, i + CHUNK) }, date: { gte: since } }, _sum: { spend: true, purchases: true } });
      for (const r of rows) {
        const key = byAd.get(r.objectId)!;
        const k = `${key}#${dayOf(r.date)}`;
        const usd = money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
        const cur = sums.get(k) ?? { spend: 0, purchases: 0 };
        cur.spend = usd === null || cur.spend === null ? null : cur.spend + usd.toNumber();
        cur.purchases += r._sum.purchases ?? 0;
        sums.set(k, cur);
      }
    }
    for (const [key, f] of out) {
      f.trend = days.map((d) => {
        const s = sums.get(`${key}#${d}`);
        const orders = s ? s.purchases / pixelFactor : 0;
        return s && s.spend !== null && orders > 0 ? Math.round((s.spend / orders) * 100) / 100 : null;
      });
    }
  }
  return new Map([...out].map(([k, { latest: _l, ...f }]) => [k, f]));
}

/** the bank videos somebody asked new hooks for (an open or a finished request), by the video's bank name — one read of the requests, not one key per card */
export async function hooksAskedForBank(): Promise<Set<string>> {
  const rows = await db.videoRequest.findMany({ where: { kind: "new_hooks", status: { in: ["asked", "with_hermes", "ready", "uploaded"] }, videoKey: { startsWith: "bank|" } }, select: { videoKey: true }, take: 5000 });
  return new Set(rows.map((r) => r.videoKey.slice("bank|".length)));
}

/**
 * D369 · the same facts for the final videos (no `V` number), joined through their creative: the ad set and page of the latest ad, the day the first one began and the country their campaigns agree on. Kept for a few minutes like the numbered ones;
 * a failed read is an empty map (those parts stay «—»). The key is the bank row's id.
 */
export const loadCreativeFacts = (now: Date): Promise<Map<string, AdFacts>> =>
  memo(`bank:creative-facts:${now.toISOString().slice(0, 10)}`, FACTS_TTL_MS, async () => {
    // the page needs only the ad set, the page and the country: no spend read, no whole-account read (the lives are the states pass's)
    const { runs } = await loadCreativeRuns(undefined, { spend: false, names: false });
    const by = new Map<string, typeof runs>();
    for (const r of runs) (by.get(r.bankId!) ?? by.set(r.bankId!, []).get(r.bankId!)!).push(r);
    const out = new Map<string, AdFacts>();
    for (const [id, rs] of by) {
      const latest = [...rs].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0]!;
      const first = rs.map((r) => r.at).filter((x): x is number => typeof x === "number").sort((a, b) => a - b)[0];
      out.set(id, { adset: latest.adset ?? null, page: latest.page ?? null, firstRunDay: first === undefined ? null : dayOf(new Date(first)), trend: Array(DAYS).fill(null) as (number | null)[], country: derivedCountry(rs) });
    }
    return out;
  });
