/**
 * What the ads that point at a landing page spent (T8 · D161): the site's own Meta numbers, per product and page code («LP1» from the ad's name), in dollars at the owner's rates.
 * Read only. A currency with no rate makes that page's spend unknown (null), never a partial sum — the same rule as the numbers screen.
 */
import { toUsd } from "@/core/currency";
import { db } from "./db";
import { getSetting } from "./settings";
import { loadRates } from "./money";

export interface PageSpend {
  /** dollars per `product|lpCode`; null = not known */
  spend: Map<string, number | null>;
  /** the card's fee as a fraction */
  fx: number;
  landing: { productCode: string; lpCode: string; url: string }[];
}

export async function loadPageSpend(from: Date, to: Date): Promise<PageSpend> {
  const [rows, ads, adsets, campaigns, rates, fxRaw, landing] = await Promise.all([
    db.insightDaily.groupBy({ by: ["objectId", "currency"], where: { level: "ad", date: { gte: from, lt: to } }, _sum: { spend: true } }),
    db.ad.findMany({ select: { metaId: true, lpCode: true, adSetId: true } }),
    db.adSet.findMany({ select: { id: true, campaignId: true } }),
    db.campaign.findMany({ select: { id: true, productCode: true, account: { select: { currency: true } } } }),
    loadRates(),
    getSetting("economics.fx_fee"),
    getSetting("landing.pages"),
  ]);
  const adInfo = new Map(ads.map((a) => [a.metaId, a]));
  const campaignOfSet = new Map(adsets.map((s) => [s.id, s.campaignId]));
  const campaign = new Map(campaigns.map((c) => [c.id, c]));
  const spend = new Map<string, number | null>();
  for (const r of rows) {
    const a = adInfo.get(r.objectId);
    const c = a ? campaign.get(campaignOfSet.get(a.adSetId) ?? "") : undefined;
    if (!a?.lpCode || !c?.productCode) continue;
    const key = `${c.productCode}|${a.lpCode}`;
    const usd = toUsd(r._sum.spend ?? 0, r.currency ?? c.account?.currency, rates);
    const before = spend.get(key);
    if (usd.usd === null || before === null) spend.set(key, null);
    else spend.set(key, (before ?? 0) + usd.usd.toNumber());
  }
  const fx = Number(fxRaw);
  return { spend, fx: Number.isFinite(fx) ? fx : 0, landing: Array.isArray(landing) ? (landing as PageSpend["landing"]) : [] };
}
