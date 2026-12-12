/**
 * D240 · CREATIVE PERFORMANCE — the read door «per ad, per day» (docs/CREATIVE_PERFORMANCE_CONTRACT_AR.md; step 22 of the Almashhad plan). Pure: facts in, rows out.
 *
 * Why a second door: `/api/v1/vp/performance` answers only the ads a studio script is tied to, so for «المشهد» it came back `{rows: []}`. This one answers EVERY ad the site holds.
 *
 * The numbers are the media buyer's own page's, not a second arithmetic: a row's counts come from `indexFacts(...).counted` (the table's fact index) over a window of that one
 * day, and its figures from `viewOf` + `metricsOf` (the calculator every screen shares). The day of a Meta row is the archive's day; the day of an order is the Amman day it was placed.
 * So summing the rows of an ad over a window gives the page's counts for that ad and window; the page's costs are the ratios of those sums (a cost is never averaged over days).
 *
 *   spend_usd    = what left the pocket: Meta's spend in dollars × (1 + the card fee) — the page's «الصرف»; `meta_spend_usd` is Meta's own, without the fee
 *   results      = the pixel's Purchase events of the day (the page's «Purchase بالبكسل»)
 *   pixel_cost   = spend_usd ÷ results (the page's «CPA بكسل»)
 *   real_cost    = pixel_cost × the owner's factor (`realCostFactor` of the judging settings) — the owner's «تكلفة الطلب الحقيقي» on the pixel basis
 *   orders       = the OMS orders tied to the ad by its id, placed that day (fake ones never count) · confirmed = mature ones the OMS confirmed (as the page) · delivered · collected = delivered ones with cash collected
 *
 * A figure that cannot be told is `null` — never 0: no Meta row that day → no spend / results / pixel cost; a currency with no rate → no money at all (`rate_missing` names it); no Purchase → no pixel cost.
 * Totals only: no field of a customer exists anywhere in here, and the route checks the whole answer again before it leaves (`assertSafe`).
 */
import { addDays, eachDay } from "./dates";
import { indexFacts, metricsOf, type InsightRow, type OrderRow } from "./ads-table";
import { targetsOf, viewOf, type Product } from "./ads-model";
import { breakevenOf, type CampaignRules } from "./rules-v2";
import { privacyHits } from "@/gateway/privacy";

/** The window of one call: at most this many days (the same as the studio's door). */
export const MAX_DAYS = 31;

export interface CpAd {
  /** Meta id */
  id: string;
  name: string;
  adSetId: string;
  campaignId: string;
  creativeCode: string | null;
  /** the campaign's market (SY · JO …), null when neither its name nor its account says */
  country: string | null;
  productCode: string | null;
}

/** An OMS order of an ad: the table's row, plus whether cash was collected for it (the amount stays in the database). */
export interface CpOrder extends OrderRow {
  cashCollected: boolean;
}

export interface CreativeRow {
  ad_id: string;
  adset_id: string;
  campaign_id: string;
  ad_name: string | null;
  creative_code: string | null;
  country: string | null;
  product_code: string | null;
  date: string;
  spend_usd: number | null;
  meta_spend_usd: number | null;
  impressions: number | null;
  video3s: number | null;
  results: number | null;
  pixel_cost: number | null;
  real_cost: number | null;
  orders: number;
  /** orders old enough for the OMS to have decided (the confirmation rate's denominator) */
  mature_orders: number;
  confirmed: number;
  delivered: number;
  collected: number;
  /** the currencies with no rate behind this day's spend (then every money figure is null); null when none */
  rate_missing: string | null;
}

export interface ProductBreakEven {
  product_code: string;
  /** the market the economics below are for (the product's home market): another market's campaign is not judged with them, as the page does; null when the product has no economics row */
  home_market: string | null;
  /** what the owner typed in the judging settings: the most one REAL order may cost; null until he types it */
  break_even_usd: number | null;
  /** from the product's economics: the estimated margin of one order before ads, and the cost per order that keeps the share of profit the owner wants; null while its money is not known */
  economics_margin_usd: number | null;
  target_order_cost_usd: number | null;
  /** the economics are an estimate (fewer than 50 real shipments behind them) */
  economics_estimated: boolean | null;
}

export interface JudgeSettings {
  /** the owner saved his judging settings; false = every figure below is the process default, and `real_cost` rests on the default factor */
  rules_saved: boolean;
  real_cost_factor: number;
  judge_days: number;
  ignore_first_day: boolean;
  target_cost_usd: number | null;
  adset_pause_days: number;
  ad_spend_zero_sales_usd: number | null;
  ad_spend_one_sale_usd: number | null;
  ad_days_above_breakeven: number;
}

export interface CreativePerformance {
  rows: CreativeRow[];
  products: ProductBreakEven[];
  judge: JudgeSettings;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Free text from Meta (an ad's name) is kept when clean and dropped when it looks like a phone, an e-mail or a secret — never cleaned and sent. */
/** a Meta id or an id of ours: kept only when it looks like one (a stray string could stop the whole answer at the net under the route) */
const safeId = (v: string | null): string | null => (v && /^[A-Za-z0-9_.-]{1,64}$/.test(v) && privacyHits(v).length === 0 ? v : null);
const safeCode = (v: string | null): string | null => (v && /^[A-Za-z0-9_.-]{1,40}$/.test(v) && privacyHits(v).length === 0 ? v : null);
const clean = (text: string): string | null => (text && privacyHits(text).length === 0 ? text.slice(0, 200) : null);

export interface BuildInput {
  ads: readonly CpAd[];
  /** the ad-level Meta days inside the window, already in dollars (src/lib/ads-table.ts `insightRowOf`) */
  insights: readonly InsightRow[];
  orders: readonly CpOrder[];
  /** every product the site knows (the page's `toProduct`) */
  products: readonly Product[];
  rules: CampaignRules;
  /** the owner saved `campaign.rules` (default true) */
  rulesSaved?: boolean;
  /** the window, both days included (YYYY-MM-DD) */
  from: string;
  to: string;
  nowMs: number;
}

export function buildCreativePerformance(input: BuildInput): CreativePerformance {
  const { ads, rules } = input;
  const days = new Set(eachDay(input.from, input.to));
  const inWindow = <T extends { day: string }>(r: T) => days.has(r.day);
  const insights = input.insights.filter((r) => r.level === "ad" && inWindow(r));
  const orders = input.orders.filter(inWindow);
  const known = new Map(ads.map((a) => [a.id, a]));

  // the page's own fact index: ads as leaves, their own Meta days and their orders by id — then one window per (ad, day)
  const facts = indexFacts(
    ads.map((a) => ({ id: a.id, level: "ad" as const, children: [] })),
    insights.filter((r) => known.has(r.id)),
    orders.filter((o) => o.adId !== null && known.has(o.adId)),
    input.nowMs,
  );

  // which (ad, day) pairs have anything: a Meta row, or an order tied to the ad
  const pairs = new Map<string, Set<string>>();
  const touch = (adId: string, day: string) => {
    const set = pairs.get(adId);
    if (set) set.add(day);
    else pairs.set(adId, new Set([day]));
  };
  for (const r of insights) if (known.has(r.id)) touch(r.id, r.day);
  const cash = new Map<string, number>();
  for (const o of orders) {
    if (o.adId === null || !known.has(o.adId)) continue;
    touch(o.adId, o.day);
    if (o.status === "delivered" && o.cashCollected) cash.set(`${o.adId}\u0000${o.day}`, (cash.get(`${o.adId}\u0000${o.day}`) ?? 0) + 1);
  }

  const rows: CreativeRow[] = [];
  for (const ad of ads) {
    const dayList = pairs.get(ad.id);
    if (!dayList) continue;
    // the same for every day of the ad: worked out once
    const id = safeId(ad.id);
    const adset = safeId(ad.adSetId);
    const campaign = safeId(ad.campaignId);
    if (id === null || adset === null || campaign === null) continue;
    const who = { ad_name: clean(ad.name), creative_code: safeCode(ad.creativeCode), country: safeCode(ad.country), product_code: safeCode(ad.productCode) };
    for (const day of dayList) {
      const w = { from: day, to: day };
      const c = facts.counted("ad", ad.id, w);
      const m = metricsOf(c, viewOf(c.counts, undefined), null);
      const k = c.counts;
      const money = c.hasInsights && !k.fxMissing?.length;
      const pixelCost = m.cpaPixel;
      rows.push({
        ad_id: id,
        adset_id: adset,
        campaign_id: campaign,
        ...who,
        date: day,
        spend_usd: m.spend,
        meta_spend_usd: money ? r2(k.spend) : null,
        impressions: c.hasInsights ? k.impressions : null,
        video3s: c.hasInsights ? k.v3s : null,
        results: c.hasInsights ? k.purchases : null,
        pixel_cost: pixelCost,
        real_cost: pixelCost === null ? null : r2(pixelCost * rules.realCostFactor),
        orders: k.orders,
        mature_orders: k.mature,
        confirmed: k.confirmed,
        delivered: k.delivered,
        collected: cash.get(`${ad.id}\u0000${day}`) ?? 0,
        rate_missing: k.fxMissing?.length ? (/^[A-Za-z0-9_.,-]{1,40}$/.test(k.fxMissing.join(",")) ? k.fxMissing.join(",") : "unknown") : null,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.ad_id.localeCompare(b.ad_id));

  // every product the rows or the economics name, once
  const codes = [...new Set([...input.products.map((p) => p.code), ...ads.map((a) => a.productCode)])].filter((c): c is string => safeCode(c) !== null).sort();
  const products: ProductBreakEven[] = codes.map((code) => {
    const p = input.products.find((x) => x.code === code);
    const t = p && !p.moneyMissing ? targetsOf(p) : null;
    return { product_code: code, home_market: p ? safeCode(p.market) : null, break_even_usd: breakevenOf(rules, code), economics_margin_usd: t?.margin ?? null, target_order_cost_usd: t?.tOrder ?? null, economics_estimated: t ? t.estimated : null };
  });

  return {
    rows,
    products,
    judge: {
      rules_saved: input.rulesSaved ?? true,
      real_cost_factor: rules.realCostFactor,
      judge_days: rules.judgeDays,
      ignore_first_day: rules.ignoreFirstDay,
      target_cost_usd: rules.targetCost,
      adset_pause_days: rules.adsetPauseDays,
      ad_spend_zero_sales_usd: rules.ad.spendZeroSales,
      ad_spend_one_sale_usd: rules.ad.spendOneSale,
      ad_days_above_breakeven: rules.ad.daysAboveBreakeven,
    },
  };
}

/** The orders' read window: Amman days begin up to three hours before the UTC date; the page reads the same margin. Orders are filtered to the window's own days after. */
export function orderReadWindow(from: string, to: string): { gte: number; lt: number } {
  return { gte: Date.parse(`${from}T00:00:00Z`) - 3 * 3_600_000, lt: Date.parse(`${addDays(to, 1)}T00:00:00Z`) + 3 * 3_600_000 };
}
