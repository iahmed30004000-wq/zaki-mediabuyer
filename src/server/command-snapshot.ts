/**
 * Gathers what `GET /api/v1/command/snapshot` folds (src/core/command-snapshot.ts). READ ONLY: every query is a `select` of the named columns — there is no
 * `select *` and no include of a customer or token column, so a field nobody asked for cannot travel. Days are the archive's UTC days, as in truth.ts.
 */
import { campaignMarket } from "@/core/markets";
import { buildAdsDaily, buildRounds, buildSnapshot, buildVideoBank, dayKey, type InsightFact, type OrderFact, type ProductDayFact, type Snapshot } from "@/core/command-snapshot";
import { db } from "./db";
import { spendConverter } from "./money";
import { countedFilter } from "./counted-orders";

export async function loadSnapshot(range: { from: string; to: string; start: Date; end: Date }, now = new Date()): Promise<Snapshot> {
  const [insights, orders, productDays, runs, videos, pending, structure, econ, money] = await Promise.all([
    db.insightDaily.findMany({ where: { level: "ad", date: { gte: range.start, lt: range.end } }, select: { objectId: true, date: true, spend: true, currency: true, source: true, purchases: true } }),
    db.attributedOrder.findMany({ where: { createdAtOms: { gte: range.start, lt: range.end }, isFake: false, ...(await countedFilter()) }, select: { createdAtOms: true, market: true, productCode: true, channel: true, adId: true, adSetId: true, status: true } }),
    db.productDay.findMany({ where: { date: { gte: range.start, lt: range.end } }, select: { productCode: true, date: true, spend: true, pixelPurchases: true, ordersIn: true, delivered: true } }),
    db.workflowRun.findMany({ where: { startedAt: { gte: range.start, lt: range.end }, workflow: { domain: "ads" }, status: { in: ["ok", "failed", "missed", "lost"] } }, select: { startedAt: true, summary: true } }),
    db.videoBankItem.findMany({ select: { productCode: true, status: true } }),
    db.approval.count({ where: { status: "pending", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    db.ad.findMany({ select: { metaId: true, adSet: { select: { metaId: true, pageCode: true, campaign: { select: { productCode: true, parsedMarket: true, marketConfirmed: true, parsedObjective: true, account: { select: { market: true } } } } } } } }),
    db.productEconomics.findMany({ select: { productCode: true, market: true } }),
    spendConverter(),
  ]);

  const ads = new Map(structure.map((a) => [a.metaId, a]));
  const pageOfAdSet = new Map(structure.map((a) => [a.adSet.metaId, a.adSet.pageCode]));
  const marketOf = (a: (typeof structure)[number]) => campaignMarket(a.adSet.campaign.parsedMarket ?? a.adSet.campaign.marketConfirmed, a.adSet.campaign.account?.market);

  const insightFacts: InsightFact[] = insights.map((i) => {
    const a = ads.get(i.objectId);
    const usd = money.usd(i).usd;
    return {
      date: dayKey(i.date),
      country: a ? marketOf(a) : null,
      product: a?.adSet.campaign.productCode ?? null,
      objective: a?.adSet.campaign.parsedObjective ?? null,
      page: a?.adSet.pageCode ?? null,
      usd: usd === null ? null : usd.toString(),
      purchases: i.purchases,
    };
  });

  const orderFacts: OrderFact[] = orders.map((o) => ({
    date: dayKey(o.createdAtOms),
    country: o.market || null,
    product: o.productCode || null,
    channel: o.channel,
    page: (o.adId ? ads.get(o.adId)?.adSet.pageCode : undefined) ?? (o.adSetId ? pageOfAdSet.get(o.adSetId) : undefined) ?? null,
    delivered: o.status === "delivered",
  }));

  const home = new Map(econ.map((e) => [e.productCode, e.market || null]));
  const dayFacts: ProductDayFact[] = productDays.map((p) => ({
    date: dayKey(p.date),
    country: home.get(p.productCode) ?? null,
    product: p.productCode,
    usd: p.spend === null ? null : p.spend.toString(),
    pixelPurchases: p.pixelPurchases,
    ordersIn: p.ordersIn,
    delivered: p.delivered,
  }));

  return buildSnapshot({
    now,
    from: range.from,
    to: range.to,
    adsDaily: buildAdsDaily(insightFacts, orderFacts, dayFacts),
    rounds: buildRounds(runs),
    videoBank: buildVideoBank(videos),
    pendingApprovals: pending,
  });
}
