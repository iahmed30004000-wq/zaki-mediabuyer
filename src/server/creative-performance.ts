/**
 * D240 · the read of «creative performance» (docs/CREATIVE_PERFORMANCE_CONTRACT_AR.md): gathers what the page «الإعلانات» reads — every ad, its ad-level Meta days, the OMS orders tied to the ad,
 * the product economics and the owner's judging settings — and hands it to the pure builder (src/core/creative-performance.ts). Read only: nothing here writes, and nothing reaches Meta.
 * The rows are read by the same functions the table reads them with (`insightRowOf`, `orderRowOf`), so a number cannot drift from the page's.
 */
import { buildCreativePerformance, orderReadWindow, type CpAd, type CpOrder, type CreativePerformance } from "@/core/creative-performance";
import { campaignMarket } from "@/core/markets";
import { readRules } from "@/core/rules-v2";
import { rulesFrom } from "@/core/rejection";
import { insightRowOf, orderRowOf } from "@/lib/ads-table";
import { toProduct } from "@/lib/source";
import { db } from "./db";
import { spendConverter } from "./money";
import { getSetting } from "./settings";
import { countedFilter } from "./counted-orders";

/** `from`/`to` are YYYY-MM-DD, both included. */
export async function loadCreativePerformance(from: string, to: string, now = new Date()): Promise<CreativePerformance> {
  const w = orderReadWindow(from, to);
  const [insights, orders, econ, money, rulesRaw, refusalRaw] = await Promise.all([
    db.insightDaily.findMany({
      where: { level: "ad", date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
      select: { level: true, objectId: true, date: true, spend: true, currency: true, source: true, impressions: true, linkClicks: true, purchases: true, video3s: true, thruplays: true, conversations: true, frequency: true },
    }),
    db.attributedOrder.findMany({
      where: { createdAtOms: { gte: new Date(w.gte), lt: new Date(w.lt) }, isFake: false, ...(await countedFilter()), adId: { not: null } },
      select: { adId: true, adSetId: true, campaignId: true, createdAtOms: true, status: true, matureAt: true, channel: true, rejectionReason: true, returnReason: true, collected: true },
    }),
    db.productEconomics.findMany(),
    spendConverter(),
    getSetting("campaign.rules"),
    getSetting("rejection.rules"),
  ]);
  // only the ads that have a Meta day or an order in the window can have a row: the table is read for those
  const seen = [...new Set([...insights.map((r) => r.objectId), ...orders.map((o) => o.adId).filter((x): x is string => !!x)])];
  const ads = seen.length
    ? await db.ad.findMany({
        where: { metaId: { in: seen } },
        select: { metaId: true, name: true, creativeCode: true, adSet: { select: { metaId: true, campaign: { select: { metaId: true, productCode: true, parsedMarket: true, account: { select: { market: true } } } } } } },
      })
    : [];
  const refusalRules = rulesFrom(refusalRaw);
  const cpAds: CpAd[] = ads.map((a) => ({
    id: a.metaId,
    name: a.name,
    adSetId: a.adSet.metaId,
    campaignId: a.adSet.campaign.metaId,
    creativeCode: a.creativeCode,
    country: campaignMarket(a.adSet.campaign.parsedMarket, a.adSet.campaign.account?.market) ?? null,
    productCode: a.adSet.campaign.productCode,
  }));
  const cpOrders: CpOrder[] = orders.map((o) => ({ ...orderRowOf(o, refusalRules), cashCollected: o.collected !== null && Number(o.collected) > 0 }));
  return buildCreativePerformance({
    ads: cpAds,
    insights: insights.map((r) => insightRowOf(r, money)),
    orders: cpOrders,
    products: econ.map((e) => toProduct(e)),
    rules: readRules(rulesRaw),
    rulesSaved: rulesRaw !== null && rulesRaw !== undefined,
    from,
    to,
    nowMs: now.getTime(),
  });
}
