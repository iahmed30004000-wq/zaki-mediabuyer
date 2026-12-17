/**
 * «الإعلانات» as the screen reads it (v3 · C): one tree — campaign → ad set → ad — with, for every row, the numbers of the
 * chosen range, the same numbers for the window before (what «قارن» sets beside them), today's and yesterday's spend, the
 * days it has been running and what its name says. The arithmetic is src/core/ads-table.ts (and `viewOf`, the calculator
 * every screen shares); this file gathers: the database (MOCK_MODE=0) or the demo set, run through the very same code.
 *
 * A screen is real or it is demo — never both. In demo the same pipeline runs over made-up days built from the demo counts.
 */
import { addDays, ammanKey, keyMs, parseRange, previousRange, rangeLabel, type Range } from "@/core/dates";
import { daysRunning, earliest, indexFacts, metricsOf, stageIsTest, testShareOf, type InsightRow, type Level, type Metrics, type Node, type OrderRow, type Share } from "@/core/ads-table";
import { mergeMissing, toUsd } from "@/core/currency";
import { currencyGate } from "@/core/rulebook";
import { campaignMarket, marketName, productMarkets } from "@/core/markets";
import { MARKET_AR, OBJECTIVE_AR, STAGE_AR, parseAdName, parseAdSetName, parseCampaignName } from "@/core/naming";
import { nameOf, productLabels } from "@/core/product-name";
import { breakevenOf, breakevenShownOf, readRules } from "@/core/rules-v2";
import { isSalesCampaign, normalizeKinds } from "@/core/campaign-kind";
import { DEMO, targetsOf, viewOf, type Product, type RowStatus, type RowView } from "@/lib/mock/data";
import { statusOf, toProduct } from "@/lib/source";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { forViewer } from "@/server/redact";
import { loadProductMarkets, spendConverter, type SpendConverter } from "@/server/money";
import { isDemo } from "@/core/readiness";
import { refusalOf, rulesFrom } from "@/core/rejection";
import type { VerdictSnap } from "@/core/verdict-snapshot";
import { countedFilter } from "@/server/counted-orders";

// ───────────────────────────── what a screen row is ─────────────────────────────

/** The item card's view of a row (the side sheet reads it). */
export interface TreeRow {
  id: string;
  level: Level;
  name: string;
  status: RowStatus;
  note?: string;
  product: { code: string; name: string } | null;
  market: string;
  decoded: string[] | null;
  needsNaming?: boolean;
  learning?: { events: number; of: number };
  budget?: number;
  /** this object holds a daily budget of its own, so «اقترح زيادة» has something to raise */
  canScale?: boolean;
  counts?: { impressions: number; clicks: number; orders: number; confirmed: number; delivered: number; conversations: number | null };
  view: RowView;
  tOrder: number | null;
  /** the ad account (Meta id) of this row: an ad set or an ad is in its campaign's */
  account?: string;
  /** step 13: the site said (in the last day) that this should stop, and its account is «يدوي» — the red line, and the button «وقّف» / «شغّلها» */
  losing?: string;
  children: TreeRow[];
}

export interface TableRow extends TreeRow {
  /** an ad set's page code (SP · VP…); a campaign's are its ad sets'; an ad shows its ad set's */
  pages: string[];
  /** the campaign's stage is a test (true), a scale (false) or unreadable (null); children inherit */
  isTest: boolean | null;
  startTime: string | null;
  days: number | null;
  spendToday: number | null;
  spendYesterday: number | null;
  adsCount: number | null;
  /** the range's numbers, and the window before's — for «قارن» */
  m: Metrics;
  prev: Metrics;
  /** D231: the campaign is not for sales — its verdict is not worked out from orders */
  notSales?: boolean;
  /** v6 · P11: currencies with no rate behind this row's numbers in the range or the window before */
  missingRates?: string[];
  /** the owner's break-even for the row's product (null until he types it) */
  breakeven: number | null;
  /** D339: a campaign that runs, or stopped in the last 7 days, in a running ad account. false = the archive. Absent on an ad set and an ad. */
  recent?: boolean;
  /** for an ad: its creative code (the thumbnail) and the rest of what its name says */
  creativeCode: string | null;
  codes: string | null;
  children: TableRow[];
}

export interface AdsTableData {
  demo: boolean;
  range: Range;
  label: string;
  today: string;
  rows: TableRow[];
  products: { code: string; name: string }[];
  pages: string[];
  share: Share;
  /** the owner's target for the cost of a real order (null until he types it) */
  target: number | null;
  stepPct: number;
  rulesMissing: boolean;
  /** v6 · P11: every currency with no rate anywhere in the table */
  missingRates?: string[];
  /** D339: the stored colour verdicts (groups and ads) the table shows on its rows; absent = none kept yet */
  verdicts?: VerdictSnap;
  /** the owner may press «حدّث الحكم» */
  canRefreshVerdict?: boolean;
  /** D339: how many campaigns are in the default view and in the archive (the page sends only the rows of the scope in the address, so the counts travel as numbers) */
  scopeCounts?: { recent: number; archive: number };
}

// ───────────────────────────── where the facts come from ─────────────────────────────

export interface SAd {
  id: string;
  name: string;
  status: RowStatus;
  note?: string;
  start: string | null;
}
export interface SAdSet {
  id: string;
  name: string;
  status: RowStatus;
  pageCode: string | null;
  budget: number | null;
  start: string | null;
  ads: SAd[];
}
export interface SCampaign {
  id: string;
  name: string;
  status: RowStatus;
  market: string;
  productCode: string | null;
  stage: string | null;
  namingOk: boolean;
  budget: number | null;
  start: string | null;
  adsets: SAdSet[];
  /** D231: not a sales campaign (hiring, followers…: the owner's mark, else Meta's objective): no order cost, no verdict by orders */
  notSales?: boolean;
  /** v6 · P11: the account bills in another currency: its budgets are shown in dollars here and are not raised from this screen */
  foreign?: boolean;
  /** the ad account this campaign belongs to (its Meta id): the ads manager groups and judges the write buttons by it */
  account?: string;
  /** D339: the ad account is running (Meta's own status 1 / ACTIVE); false = a closed or disabled account: its campaigns are the archive. Absent = not told (the demo): running. */
  accountActive?: boolean;
}

export interface Source {
  demo: boolean;
  /** step 13: object id → the red line the site wrote for it today (a «يدوي» account's alarm) */
  alarms?: Record<string, string>;
  products: Product[];
  campaigns: SCampaign[];
  insights: InsightRow[];
  orders: OrderRow[];
  /** the video behind an ad's creative code (CR…): its V name and JOB, when the bank knows which Drive file it is */
  videoOf?: Record<string, { v: string; job: string }>;
  /** v6 · P11: the markets each product was seen in (all time); absent in the demo — then the campaigns say */
  markets?: ReturnType<typeof productMarkets>;
}

export interface Ctx {
  /** the card's fee, 0.01 */
  fx: number;
  /** the share of the day's spend tests may take (0.2) */
  testLimit: number;
  stepPct: number;
  target: number | null;
  breakeven: (productCode: string | null) => number | null;
  rulesMissing: boolean;
}

/** «فيديو CR09500» — and, when the bank knows the file behind it, «· V12 · JOB-…». */
export const videoLine = (cr: string, videoOf?: Source["videoOf"]): string => {
  const v = videoOf?.[cr];
  return v ? `فيديو ${cr} · ${v.v} · ${v.job}` : `فيديو ${cr}`;
};

const MS_DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** The real facts: Meta's archive (InsightDaily, at every level it has) and the OMS orders, over the days the screen needs. */
/** Creative code → the bank's V name and JOB, joined on the Drive file they share. A file two bank items share keeps the first one read. */
export function videoMap(assets: { crCode: string; driveFileId: string | null }[], bank: { driveFileId: string | null; vName: string; job: string }[]): Record<string, { v: string; job: string }> {
  const byFile = new Map<string, { v: string; job: string }>();
  for (const b of bank) if (b.driveFileId && !byFile.has(b.driveFileId)) byFile.set(b.driveFileId, { v: b.vName, job: b.job });
  const out: Record<string, { v: string; job: string }> = {};
  for (const a of assets) {
    const hit = a.driveFileId ? byFile.get(a.driveFileId) : undefined;
    if (hit) out[a.crCode] = hit;
  }
  return out;
}

/** One stored Meta day of one object as the table counts it (dollars at the owner's rates; a currency with no rate is `fxMissing`, never a zero that looks like spend). `creative-performance` reads its days through the same function. */
export function insightRowOf(
  r: { level: string; objectId: string; date: Date; spend: unknown; currency: string | null; source: string | null; impressions: number; linkClicks: number; purchases: number; video3s: number; thruplays: number; conversations: number; frequency: unknown },
  money: SpendConverter,
): InsightRow {
  const dollars = money.usd(r);
  return {
    level: r.level as Level,
    id: r.objectId,
    day: dayOf(r.date),
    ...(dollars.usd === null ? { fxMissing: dollars.missing! } : {}),
    spend: dollars.usd?.toNumber() ?? 0,
    impressions: r.impressions,
    clicks: r.linkClicks,
    purchases: r.purchases,
    v3s: r.video3s,
    thru: r.thruplays,
    conversations: r.conversations,
    frequency: Number(r.frequency),
  };
}

/** One OMS order as the table counts it: the Amman day it was placed, its status, when it matures, and who its refusal reason points at. */
export function orderRowOf(o: { adId: string | null; adSetId: string | null; campaignId: string | null; createdAtOms: Date; status: string; matureAt: Date; channel: string; rejectionReason: string | null; returnReason: string | null }, refusalRules: ReturnType<typeof rulesFrom>): OrderRow {
  return { adId: o.adId, adSetId: o.adSetId, campaignId: o.campaignId, day: ammanKey(o.createdAtOms), status: o.status, matureAt: o.matureAt.getTime(), messaging: o.channel !== "website", refusal: refusalOf(o, refusalRules)?.source ?? null };
}

/** step 13: puts the site's red line on the rows it spoke about (any level; a row nobody spoke about is untouched). */
export function markLosing(rows: TreeRow[], alarms: Record<string, string>): void {
  for (const r of rows) {
    if (alarms[r.id]) r.losing = alarms[r.id];
    markLosing(r.children, alarms);
  }
}

export async function realSource(range: Range, today: string): Promise<Source> {
  const prevW = previousRange(range);
  const span = [prevW.from, range.from, addDays(today, -6)].sort()[0]!;
  const last = [range.to, today].sort().reverse()[0]!;
  const gte = new Date(keyMs(span));
  const lte = new Date(keyMs(last));

  // D218: the owner's table of why an order was refused → who it points at
  const refusalRules = rulesFrom(await getSetting("rejection.rules"));
  const kinds = normalizeKinds(await getSetting("campaign.kind"));
  const [econ, campaigns, insights, orders, assets, bank, aliasRows, money, markets, alarmRowsNewestFirst] = await Promise.all([
    db.productEconomics.findMany(),
    db.campaign.findMany({ include: { account: true, adsets: { include: { ads: true } } } }),
    db.insightDaily.findMany({
      where: { date: { gte, lte }, level: { in: ["campaign", "adset", "ad"] } },
      select: { level: true, objectId: true, date: true, spend: true, currency: true, source: true, impressions: true, linkClicks: true, purchases: true, video3s: true, thruplays: true, conversations: true, frequency: true },
    }),
    db.attributedOrder.findMany({
      where: { createdAtOms: { gte: new Date(keyMs(span) - 3 * 3_600_000), lt: new Date(keyMs(last) + 21 * 3_600_000) }, isFake: false, ...(await countedFilter()) },
      select: { adId: true, adSetId: true, campaignId: true, createdAtOms: true, status: true, matureAt: true, channel: true, rejectionReason: true, returnReason: true },
    }),
    db.creativeAsset.findMany({ where: { driveFileId: { not: null } }, select: { crCode: true, driveFileId: true } }),
    db.videoBankItem.findMany({ where: { driveFileId: { not: null } }, select: { driveFileId: true, vName: true, job: true } }),
    db.productAlias.findMany({ select: { productCode: true, alias: true } }),
    spendConverter(),
    loadProductMarkets(),
    // step 13: what the site said to stop today on a «يدوي» account (the run log's alarm rows)
    db.ruleRun.findMany({ where: { action: "alarm", createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } }, orderBy: { createdAt: "desc" }, select: { targetId: true, sentence: true }, take: 500 }),
  ]);
  // U-08: a product is written by its Arabic name (the OMS name, else an Arabic alias)
  const labels = productLabels(econ, aliasRows);
  // v6 · P11: a budget is in the account's currency; the table is dollars (no rate: no budget shown, never a foreign figure with a «$»)
  const budgetIn = (v: unknown, currency: string): number | null => (v === null || v === undefined ? null : toUsd(String(v), currency, money.rates).usd?.toDecimalPlaces(2).toNumber() ?? null);
  const alarmRows = [...alarmRowsNewestFirst].reverse(); // the newest wins
  return {
    demo: false,
    alarms: Object.fromEntries(alarmRows.map((r) => [r.targetId, r.sentence])),
    markets,
    videoOf: videoMap(assets, bank),
    products: econ.map((e) => toProduct({ ...e, name: nameOf(labels, e.productCode) })),
    campaigns: campaigns.map((c) => ({
      id: c.metaId,
      name: c.name,
      status: statusOf(c.status),
      market: campaignMarket(c.parsedMarket, c.account.market) ?? "",
      productCode: c.productCode,
      stage: c.stage,
      namingOk: c.namingOk,
      foreign: !currencyGate(c.account.currency).ok,
      account: c.account.metaId,
      accountActive: accountRuns(c.account.status),
      notSales: !isSalesCampaign({ metaId: c.metaId, objective: c.objective }, kinds),
      budget: budgetIn(c.dailyBudget, c.account.currency),
      start: c.startTime?.toISOString() ?? null,
      adsets: c.adsets.map((s) => ({
        id: s.metaId,
        name: s.name,
        status: statusOf(s.status, s.learningStage),
        pageCode: s.pageCode,
        budget: budgetIn(s.dailyBudget, c.account.currency),
        start: s.startTime?.toISOString() ?? null,
        ads: s.ads.map((a) => ({ id: a.metaId, name: a.name, status: statusOf(a.status), start: a.startTime?.toISOString() ?? null })),
      })),
    })),
    insights: insights.map((r) => insightRowOf(r, money)),
    orders: orders.map((o) => orderRowOf(o, refusalRules)),
  };
}

/** Meta's own word for an ad account that runs: «1» (account_status) or «ACTIVE». Anything else (disabled, unsettled, closed) is not running. */
export const accountRuns = (status: string | null | undefined): boolean => status === "1" || (status ?? "").toUpperCase() === "ACTIVE";

/** A small deterministic number from a string (the demo's frequencies and start dates — the same every time). */
const hash = (s: string) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/**
 * The demo: the demo counts spread over fourteen made-up days (heavier and lighter days, a frequency that creeps up) and
 * turned into the same kind of rows the database gives — so the screen, its ranges and «قارن» all run the real arithmetic.
 */
export function demoSource(today: string, nowMs: number): Source {
  const weights = [0.9, 1.1, 1, 1.05, 0.95, 1, 1];
  const insights: InsightRow[] = [];
  const orders: OrderRow[] = [];
  const campaigns: SCampaign[] = DEMO.campaigns.map((c, ci) => {
    const account = DEMO.accounts.find((a) => a.id === c.account);
    const parsed = parseCampaignName(c.name);
    return {
      id: c.id,
      name: c.name,
      status: c.status,
      market: account?.market ?? "SY",
      account: c.account,
      productCode: c.productCode,
      stage: parsed?.stage ?? null,
      namingOk: !c.needsNaming,
      budget: null,
      start: `${addDays(today, -(4 + ci * 3))}T08:00:00+03:00`,
      adsets: c.adsets.map((s) => ({
        id: s.id,
        name: s.name,
        status: s.status,
        pageCode: parseAdSetName(s.name)?.pageCode ?? null,
        budget: s.dailyBudget,
        start: `${addDays(today, -(4 + ci * 3))}T08:00:00+03:00`,
        ads: s.ads.map((a) => {
          const k = a.counts;
          for (let i = 0; i < 14; i++) {
            const w = (weights[i % 7] ?? 1) / 7;
            insights.push({
              level: "ad", id: a.id, day: addDays(today, -i),
              spend: r2(k.spend * w), impressions: Math.round(k.impressions * w), clicks: Math.round(k.clicks * w), purchases: Math.round(k.purchases * w),
              v3s: Math.round(k.v3s * w), thru: Math.round(k.thru * w), conversations: Math.round((k.conversations ?? 0) * w),
              frequency: r2(1.3 + (hash(a.id) % 12) / 10 + i * 0.02),
            });
          }
          // the orders, oldest statuses first, spread over the last seven days
          const rows: string[] = [
            ...Array<string>(k.delivered).fill("delivered"), ...Array<string>(k.returned).fill("returned"),
            ...Array<string>(Math.max(0, k.shipments - k.delivered - k.returned)).fill("shipped"), ...Array<string>(Math.max(0, k.confirmed - k.shipments)).fill("confirmed"),
          ];
          while (rows.length < k.orders) rows.push("new");
          rows.slice(0, k.orders).forEach((status, j) => {
            orders.push({ adId: a.id, adSetId: s.id, campaignId: c.id, day: addDays(today, -(j % 7)), status, matureAt: j < k.mature ? nowMs - MS_DAY : nowMs + 12 * 3_600_000, messaging: k.conversations !== undefined });
          });
          return { id: a.id, name: a.name, status: a.status, note: a.note, start: `${addDays(today, -(3 + (hash(a.id) % 4)))}T08:00:00+03:00` };
        }),
      })),
    };
  });
  return { demo: true, products: DEMO.products, campaigns, insights, orders };
}

// ───────────────────────────── assembling the rows ─────────────────────────────

/** Turns the facts into the screen's rows. No database here — `loadAdsTable` fetches, this computes (and is tested on its own). */
export function assembleTable(src: Source, range: Range, now: Date, ctx: Ctx): AdsTableData {
  const today = ammanKey(now);
  const yesterday = addDays(today, -1);
  const W = { cur: range, prev: previousRange(range), today: { from: today, to: today }, yesterday: { from: yesterday, to: yesterday }, d7: { from: addDays(today, -6), to: today } };
  const products = new Map(src.products.map((p) => [p.code, p]));
  const fee = (n: number | null) => (n === null ? null : r2(n * (1 + ctx.fx)));

  // D339: the objects (any level) that spent in the last 7 days; a spend whose currency has no rate counts too (it spent, only its dollars are unknown)
  const spentIds = new Set(src.insights.filter((r) => r.day >= W.d7.from && r.day <= W.d7.to && (r.spend > 0 || !!r.fxMissing)).map((r) => r.id));
  const touched = (c: SCampaign) => spentIds.has(c.id) || c.adsets.some((s) => spentIds.has(s.id) || s.ads.some((a) => spentIds.has(a.id)));

  const roots: Node[] = src.campaigns.map((c) => ({ id: c.id, level: "campaign", children: c.adsets.map((s) => ({ id: s.id, level: "adset", children: s.ads.map((a) => ({ id: a.id, level: "ad", children: [] })) })) }));
  const facts = indexFacts(roots, src.insights, src.orders, now.getTime());

  const markets = src.markets ?? productMarkets(src.campaigns.map((c) => ({ code: c.productCode, market: c.market })), new Map(src.products.map((p) => [p.code, p.market])));

  const rows: TableRow[] = src.campaigns.map((c) => {
    const own = c.productCode ? products.get(c.productCode) : undefined;
    // v6 · P11: the product's prices belong to its home market — a campaign of another market is not judged with them
    const p = own && !own.moneyMissing && markets.isHome(own.code, c.market || null) ? own : undefined;
    const t = p ? targetsOf(p) : null;
    const margin = t?.margin ?? null;
    const parsed = parseCampaignName(c.name);
    const isTest = stageIsTest(c.stage ?? parsed?.stage ?? null);
    const breakeven = ctx.breakeven(c.productCode);
    const product = own ? { code: own.code, name: marketName(own.name, markets.keyOf(own.code, c.market || null), markets) } : null;

    const measure = (level: Level, id: string) => {
      const cur = facts.counted(level, id, W.cur);
      const view = viewOf(cur.counts, p);
      const before = facts.counted(level, id, W.prev);
      const k = cur.counts;
      const missingRates = mergeMissing(cur.counts.fxMissing, before.counts.fxMissing);
      return {
        view,
        missingRates,
        m: metricsOf(cur, view, margin),
        prev: metricsOf(before, viewOf(before.counts, p), margin),
        spendToday: fee(facts.spendOf(level, id, W.today)),
        spendYesterday: fee(facts.spendOf(level, id, W.yesterday)),
        counts: { impressions: k.impressions, clicks: k.clicks, orders: k.orders, confirmed: k.confirmed, delivered: k.delivered, conversations: k.conversations ?? null },
      };
    };
    const byCost = (a: TableRow, b: TableRow) => (b.m.spend ?? -1) - (a.m.spend ?? -1) || a.name.localeCompare(b.name);

    const adsets: TableRow[] = c.adsets.map((s) => {
      const ps = parseAdSetName(s.name);
      const page = s.pageCode ?? ps?.pageCode ?? null;
      const ads: TableRow[] = s.ads.map((a) => {
        const pa = parseAdName(a.name);
        const x = measure("ad", a.id);
        return {
          id: a.id, level: "ad", name: a.name, status: a.status, note: a.note, product, market: c.market, ...(c.account ? { account: c.account } : {}),
          decoded: pa ? [videoLine(pa.creativeCode, src.videoOf), `خطّاف ${pa.hookCode}`, `زاوية ${pa.angleCode}`, `صفحة هبوط ${pa.lpCode}`] : null,
          counts: x.counts, view: x.view, tOrder: t?.tOrder ?? null,
          pages: page ? [page] : [], isTest, startTime: a.start ?? s.start ?? c.start, days: daysRunning(a.start ?? s.start ?? c.start, today),
          spendToday: x.spendToday, spendYesterday: x.spendYesterday, adsCount: null, m: x.m, prev: x.prev, breakeven, missingRates: x.missingRates, ...(c.notSales ? { notSales: true } : {}),
          creativeCode: pa?.creativeCode ?? null, codes: pa ? `${pa.hookCode} · ${pa.angleCode} · ${pa.lpCode}` : null, children: [],
        };
      });
      const x = measure("adset", s.id);
      const events = facts.counted("adset", s.id, W.d7).counts.purchases;
      return {
        id: s.id, level: "adset", name: s.name, status: s.status, product, market: c.market, ...(c.account ? { account: c.account } : {}),
        decoded: ps ? [ps.audience === "BROAD" ? "جمهور واسع" : ps.audience, `صفحة ${ps.pageCode}`, `مفهوم ${ps.conceptId}`] : null,
        learning: { events, of: 50 }, budget: s.budget ?? undefined, canScale: !c.foreign && s.budget !== null && s.budget > 0,
        counts: x.counts, view: x.view, tOrder: t?.tOrder ?? null,
        pages: page ? [page] : [], isTest, startTime: s.start ?? c.start, days: daysRunning(s.start ?? earliest(s.ads.map((a) => a.start)) ?? c.start, today),
        spendToday: x.spendToday, spendYesterday: x.spendYesterday, adsCount: s.ads.length, m: x.m, prev: x.prev, breakeven, missingRates: x.missingRates, ...(c.notSales ? { notSales: true } : {}),
        creativeCode: null, codes: null, children: ads.sort(byCost),
      };
    });

    const x = measure("campaign", c.id);
    // D339: the default view = what runs now, or stopped in the last 7 days, in a running account; everything else is «الأرشيف»
        const recent = c.accountActive !== false && (c.status !== "paused" || touched(c));
    const sumBudgets = c.adsets.reduce((n, s) => n + (s.budget ?? 0), 0);
    const budget = c.budget ?? (sumBudgets > 0 ? sumBudgets : null);
    return {
      id: c.id, level: "campaign", name: c.name, status: c.status, product, market: c.market, ...(c.account ? { account: c.account } : {}),
      decoded: parsed ? [MARKET_AR[parsed.market], own?.name ?? parsed.productCode, OBJECTIVE_AR[parsed.objective], STAGE_AR[parsed.stage]] : null,
      needsNaming: !c.namingOk, recent, budget: budget ?? undefined, canScale: !c.foreign && c.budget !== null && c.budget > 0,
      counts: x.counts, view: x.view, tOrder: t?.tOrder ?? null,
      pages: [...new Set(c.adsets.map((s) => s.pageCode ?? parseAdSetName(s.name)?.pageCode ?? null).filter((v): v is string => !!v))],
      isTest, startTime: c.start, days: daysRunning(c.start ?? earliest([...c.adsets.map((s) => s.start), ...c.adsets.flatMap((s) => s.ads.map((a) => a.start))]), today),
      spendToday: x.spendToday, spendYesterday: x.spendYesterday, adsCount: c.adsets.reduce((n, s) => n + s.ads.length, 0), m: x.m, prev: x.prev, breakeven, missingRates: x.missingRates, ...(c.notSales ? { notSales: true } : {}),
      creativeCode: null, codes: null, children: adsets.sort(byCost),
    };
  });
  rows.sort((a, b) => (b.m.spend ?? -1) - (a.m.spend ?? -1) || a.name.localeCompare(b.name));
  if (src.alarms && Object.keys(src.alarms).length) markLosing(rows, src.alarms);

  // the product filter is by code: one entry per product, under its plain name
  const seen = new Map<string, string>();
  for (const r of rows) if (r.product) seen.set(r.product.code, products.get(r.product.code)!.name);
  const missingRates = mergeMissing(...rows.map((r) => r.missingRates));
  return {
    demo: src.demo,
    range,
    label: rangeLabel(range),
    today,
    rows,
    products: [...seen].map(([code, name]) => ({ code, name })),
    pages: [...new Set(rows.flatMap((r) => r.pages))].sort(),
    // a campaign whose spend is unknown makes the share unknown, not smaller
    share: missingRates.length ? { ...testShareOf([], ctx.testLimit) } : testShareOf(rows.map((r) => ({ isTest: r.isTest, spend: r.m.spend })), ctx.testLimit),
    missingRates,
    target: ctx.target,
    stepPct: ctx.stepPct,
    rulesMissing: ctx.rulesMissing,
  };
}

async function loadAdsTableRaw(q: { d?: string | null; from?: string | null; to?: string | null }, now = new Date()): Promise<AdsTableData> {
  const range = parseRange(q, now);
  const today = ammanKey(now);
  const rules = readRules(await getSetting("campaign.rules"));
  const [fx, split, stepPct] = await Promise.all([getSetting("economics.fx_fee"), getSetting("budget.split"), getSetting("scale.step_pct")]);
  const demo = isDemo(process.env);
  const src = demo ? demoSource(today, now.getTime()) : await realSource(range, today);
  return assembleTable(src, range, now, {
    fx: Number(fx),
    testLimit: split.test,
    stepPct: Number(stepPct),
    target: demo ? 3 : rules.targetCost,
    // D339: what the table SHOWS also reads the owner's «all products» line; the rounds read `breakevenOf` (the product's own line) only
    breakeven: (code) => (demo ? (code === "TRF01" ? 4.5 : code === "TIN01" ? 6 : null) : breakevenShownOf(rules, code)),
    rulesMissing: !demo && (rules.targetCost === null || !Object.keys(rules.breakeven).length),
  });
}

/** loadAdsTable for a screen: without `money.view` no profit, margin, product cost or break-even leaves the server (docs/rebuild/05-permissions.md §3). */
export const loadAdsTable = async (...a: Parameters<typeof loadAdsTableRaw>) => forViewer(await loadAdsTableRaw(...a));
