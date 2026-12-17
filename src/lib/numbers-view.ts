/**
 * «الأرقام» as the screen reads it (v4.1): for a date range, every product's numbers and the totals — and the same numbers
 * for the window before and for the 7 days before (the two things «قارن» compares with). All of it from the database
 * (MOCK_MODE=0): the days Claude pushed for each product (ProductDay), the ads' numbers (the day's own, or the campaigns'
 * archive), the product's economics and the owner's rules. The arithmetic is src/core/numbers.ts — this file only gathers.
 *
 * Where a number comes from, in order: what was pushed for the product-day; else what the OMS orders / Meta's archive say;
 * else nothing (null, a dash). A screen is real or it is demo — never both.
 *
 * Shipping from the OMS (audit A13, D125): «انشحن» counts the orders whose ship date falls on the day (whatever day they came in); «عند المندوب» and «عالق»
 * are how the orders stand NOW, so only a window that reaches today has them. A delivered order the OMS gave no ship date is delivered, not shipped, and the
 * screen says so. The OMS sends no quantity: pieces stay a dash.
 *
 * v6 · P11: every line is a product IN A MARKET (a product seen in two markets is two lines, src/core/markets.ts), and Meta's spend is turned into dollars at
 * the owner's rates before it is added; spend with no rate leaves the line's spend unknown and names the currency. A pushed day carries no market: for a
 * product in two markets it is placed only when nothing else tells that day, and then on the «unknown market» line — never added on top of one market.
 */
import { cache } from "react";
import { mergeMissing, normalizeCurrency, rowCurrency, toUsd } from "@/core/currency";
import { isLinked, linksFrom, spendRowMarket } from "@/core/market-link";
import { refusalOf, reasonWords, rulesFrom } from "@/core/rejection";
import { loadPlaces } from "@/server/places";
import { campaignMarket, isMarketCode, marketName, productMarkets, splitKey } from "@/core/markets";
import { addDays, baselineWindow, eachDay, keyMs, ammanKey, parseRange, previousRange, rangeLabel, type Range } from "@/core/dates";
import { computeSet, coverUrgency, emptyRaw, scaleFlows, sumRaw, topReasons, totalSet, type Ctx, type NumbersSet, type Offer, type ProductNumbers, type Raw, type Reason } from "@/core/numbers";
import { matureThrough, METRIC_KEYS, seriesOf, valueOf, type MetricKey } from "@/core/compare";
import { nameOf, productLabels } from "@/core/product-name";
import { familyLineOf } from "@/core/product-family";
import { breakevenShownOf, readRules, type CampaignRules } from "@/core/rules-v2";
import { db } from "@/server/db";
import { memo } from "@/server/memo";
import { readSpendRows } from "@/server/spend-rows";
import { loadHiddenAccounts } from "@/server/hidden-accounts";
import { loadHiddenCampaigns } from "@/server/not-ours";
import { isOursSpend } from "@/core/not-ours";
import { leavesTheCount, notCountedFrom } from "@/core/order-count";
import { accountsWithSpend } from "@/server/account-activity";
import { accountActive } from "@/core/account-safety";
import { readCoverage, uncoveredDays } from "@/core/coverage";
import { getSetting } from "@/server/settings";
import { forViewer } from "@/server/redact";
import { loadRates } from "@/server/money";
import { isDemo } from "@/core/readiness";

/** D194: the line that holds the spend no product could be found for (so it is counted, and shown, instead of dropped). */
export const NO_PRODUCT = "صرف بلا منتج";
const LEVELS = ["ad", "adset", "campaign"] as const;
/** out with the courier this long with no delivery and no return = «عالق» */
export const STUCK_DAYS = 7;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const dayOf = (d: Date) => d.toISOString().slice(0, 10);
const add = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export interface NumbersData {
  demo: boolean;
  range: Range;
  label: string;
  totals: { current: NumbersSet; prev: NumbersSet; avg7: NumbersSet };
  products: ProductNumbers[];
  /** the owner's target for the cost of a real order (null until he types it) */
  target: number | null;
  stockLevels: { redDays: number; orangeDays: number; yellowDays: number };
  /** the rules he has not filled in that this screen colours with */
  rulesMissing: boolean;
  /** v6 · P11: the market the screen is filtered to; null: every market */
  market: string | null;
  /** currencies in these windows with no exchange rate (spend, or delivered orders) */
  missingRates: string[];
  /** products in two markets whose pushed days could not be placed in one (so they are not counted) */
  unplacedPushed: string[];
  /** delivered orders of this window the OMS gave no ship date: in «تسلّم», not in «انشحن» */
  deliveredNoShipDate: number;
  /** D198: the campaigns whose spend no product could be found for, by name — the line «صرف بلا منتج» says who is in it */
  noProduct?: NoProductSpend[];
  /** D198: days of this window with orders from the OMS and no Meta spend at all — the cost of an order is «ناقص» for it, not a small number */
  spendGapDays?: string[];
  /** D202: the days of the window BEFORE it («كنا») that are not complete — its spend is not a number to compare with */
  prevSpendGapDays?: string[];
  /** D218: spend (USD, with the fee) and orders of this window that no country of the site holds — said on the line «غير مربوط», never dropped */
  unlinked?: { spend: number; orders: number };
}

export interface NoProductSpend {
  /** the campaign's Meta id when the line is one campaign (so the owner can say «مش إلنا»); absent for the part of an account no ad explains */
  id?: string;
  name: string;
  /** USD */
  spend: number;
}

interface Ads {
  spend: number | null;
  impressions: number | null;
  clicks: number | null;
  purchases: number | null;
}

/** A product-day of the database as plain numbers. */
interface PD {
  ads: Ads | null;
  ordersIn: number | null;
  uniqueCustomers: number | null;
  confirmed: number | null;
  rejected: number | null;
  cancelled: number | null;
  waiting: number | null;
  rejectReasons: Reason[];
  offers: Offer[];
  aov: number | null;
  shippedOrders: number | null;
  shippedPieces: number | null;
  outForDelivery: number | null;
  stuck: number | null;
  delivered: number | null;
  returned: number | null;
  revenueShipped: number | null;
  expectedRevenue: number | null;
  stockUnits: number | null;
}

/**
 * EVERYTHING THE NUMBERS OF A STRETCH OF DAYS STAND ON, read ONCE: the product-days Claude pushed, Meta's archive, the OMS's orders and the stock — in one round of queries, whatever the number of
 * windows or days asked of it. `rawOf` sums a product over a window; `ctxOf` is the product's context as it stood on a day (its delivery rate over the 30 days before it, its pieces a day).
 * The arithmetic is src/core/numbers.ts: nothing here computes a number, it only gathers and sums.
 */
/**
 * D197: what the numbers read that does not depend on the days asked for — the economics, the campaigns, the ad sets, the ads, the stock lines, the aliases and the markets the orders were seen in. Read ONCE per request: the
 * home asks for the numbers seven times (the tab, the compare, the series, the goals…) and each one used to read all of it again.
 */
const staticRows = cache(async () => {
  const [econRows, campaignRows, adsets, ads, snaps, aliasRows, everyMarket, savedLinks] = await Promise.all([
    db.productEconomics.findMany(),
    db.campaign.findMany({ select: { metaId: true, name: true, productCode: true, parsedMarket: true, account: { select: { metaId: true, market: true, currency: true } } } }),
    db.adSet.findMany({ select: { metaId: true, campaign: { select: { metaId: true } } } }),
    db.ad.findMany({ select: { metaId: true, adSet: { select: { campaign: { select: { metaId: true } } } } } }),
    db.stockSnapshot.findMany({ orderBy: { at: "desc" }, take: 400 }),
    db.productAlias.findMany({ select: { productCode: true, alias: true } }),
    db.attributedOrder.groupBy({ by: ["productCode", "market"], where: { isFake: false }, _count: { _all: true } }),
    getSetting("country.links").then(linksFrom),
  ]);
  // D352: a campaign no product could be found for, whose name carries a family word (KamaaEye · Cliarden · Scars · YuvaHoodie · Hareer…), gets the family's own line: its spend is shown under the product, not under «صرف بلا منتج»
  const familyLabels = new Map<string, string>();
  const campaigns = campaignRows.map((c) => {
    if (c.productCode) return c;
    const f = familyLineOf(c.name);
    // a code the OMS already uses is never borrowed: the spend would attach to that product silently
    if (!f || econRows.some((e) => e.productCode === f.code)) return c;
    familyLabels.set(f.code, f.label);
    return { ...c, productCode: f.code };
  });
  // D219: the country of an ad account (the owner's link first, then the market written on it) — for the spend that names an account and no campaign (`residual:<account>`)
  const accountMarkets = new Map(campaigns.flatMap((c) => (c.account ? [[c.account.metaId, savedLinks.accounts[c.account.metaId] ?? c.account.market ?? null] as const] : [])));
  return { econRows, campaigns, adsets, ads, snaps, aliasRows, everyMarket, accountMarkets, familyLabels };
});

/** The days a read covers at least: two months back from today, so every window the home asks for (today · the week · the series of 30 days with the 30 before it · a goal's month) is inside ONE read. */
const WIDE_DAYS = 62;

/** The rows of the days (the Claude-pushed days, the spend, the orders) for a window, read once per request and per window; `gather` cuts each caller's own span out of it in memory. */
const spanRows = cache(async (from: string, to: string) => {
  const gte = new Date(keyMs(from));
  const lte = new Date(keyMs(to));
  const [pdRows, heavy] = await Promise.all([
    // what Claude pushes is written by this very process: always read fresh
    db.productDay.findMany({ where: { date: { gte, lte } } }),
    // D201: Meta's spend and the OMS's orders of two months are written by the worker every few minutes and were read, from scratch, by every page of every person (~100k rows, 1–2 s and ~200 MB each time): kept for a minute
    memo(`numbers:heavy:${from}:${to}`, HEAVY_TTL_MS, () => heavyRows(from, to)),
  ]);
  return { pdRows, spendRows: heavy.spendRows, orderRows: heavy.orderRows };
});

const HEAVY_TTL_MS = 60_000;

async function heavyRows(from: string, to: string) {
  const gte = new Date(keyMs(from));
  const lte = new Date(keyMs(to));
  const span = { gte: new Date(keyMs(from) - 3 * 3_600_000), lt: new Date(keyMs(to) + 21 * 3_600_000) };
  const [spendRows, orderRows] = await Promise.all([
    readSpendRows(gte, lte),
    // ONE read of the orders: the ones that came in during the span, the ones shipped or confirmed during it (whenever they came in), and the ones still out with the courier
    db.attributedOrder.findMany({ where: { isFake: false, OR: [{ createdAtOms: span }, { shippedAt: span }, { confirmedAt: span }, { status: "shipped" }] }, select: { createdAtOms: true, productCode: true, status: true, market: true, currency: true, shippedAt: true, method: true, confirmedAt: true, rejectionReason: true, returnReason: true } }),
  ]);
  return { spendRows, orderRows };
}

/**
 * D202: which days of a window are not complete — the ad accounts that matter (Meta says they are active, or they spent in the last 30 days) against the days each was really pulled for (`meta.coverage`, written by the pulls). Null while nothing
 * was ever recorded (a site that has not pulled since this was added keeps reading as it did): the first pull after it records the days it reached, and the rest are «ناقص» until the rebuild reaches them.
 */
async function coverageGapOf(today: string, now: Date): Promise<((w: { from: string; to: string }) => string[]) | null> {
  const [raw, accounts, spent] = await Promise.all([getSetting("meta.coverage"), db.adAccount.findMany({ select: { id: true, metaId: true, status: true } }), accountsWithSpend(now)]);
  const book = readCoverage(raw);
  if (!Object.keys(book).length) return null;
  // D359: an account the owner took off is not waited for (its days would stay «ناقص» for ever)
  const hidden = new Set(await loadHiddenAccounts());
  const required = accounts.filter((a) => (accountActive(Number(a.status)) || spent.has(a.id)) && !hidden.has(a.metaId)).map((a) => a.metaId);
  return (w) => uncoveredDays(book, required, w.from, w.to < today ? w.to : today);
}

/**
 * D201: the gathered numbers of a stretch are the same for every page that asks within a minute (the dashboard asks 4–5 times for different stretches; each run ~0.2–1 s of the process's time on two months of data):
 * kept for a minute, and dropped at once by what this process writes that they stand on (a setting, a product's economics, a day Claude pushed — `forget("numbers:")`).
 */
const GATHER_TTL_MS = 60_000;
function gather(spanFrom: string, to: string, now: Date) {
  return memo(`numbers:gather:${spanFrom}:${to}:${Math.floor(now.getTime() / 60_000)}`, GATHER_TTL_MS, () => gatherRaw(spanFrom, to, now));
}

async function gatherRaw(spanFrom: string, to: string, now: Date) {
  const rules = readRules(await getSetting("campaign.rules"));
  // D218: the owner's table of why an order was refused → who it points at, and the countries the site holds (a line of a market it does not hold is «غير مربوط»)
  const refusalRules = rulesFrom(await getSetting("rejection.rules"));
  const heldCountries = new Set((await loadPlaces().catch(() => null))?.countries.map((c) => c.key) ?? []);
  const fx = Number(await getSetting("economics.fx_fee"));
  const gte = new Date(keyMs(spanFrom));
  const lte = new Date(keyMs(to));

  const rates = await loadRates();
  /** the span in Amman days, as the instants of the orders */
  const span = { gte: new Date(keyMs(spanFrom) - 3 * 3_600_000), lt: new Date(keyMs(to) + 21 * 3_600_000) };
  const today = ammanKey(now);
  const wideFrom = addDays(today, -WIDE_DAYS);
  const [wide, fixed] = await Promise.all([spanRows(spanFrom < wideFrom ? spanFrom : wideFrom, to > today ? to : today), staticRows()]);
  const inDays = (d: Date) => d >= gte && d <= lte;
  const inSpan = (d: Date | null) => d !== null && d >= span.gte && d < span.lt;
  const pdRows = wide.pdRows.filter((r) => inDays(r.date));
  // D359: a cancelled copy of another order is not a new customer (the owner's list of reasons), and a campaign or an ad account the owner took off is not his spend
  const [notCounted, hiddenAccounts, hiddenCampaigns] = await Promise.all([getSetting("numbers.not_counted").then(notCountedFrom), loadHiddenAccounts(), loadHiddenCampaigns()]);
  const orderRows = wide.orderRows.filter((o) => (inSpan(o.createdAtOms) || inSpan(o.shippedAt) || o.status === "shipped") && !leavesTheCount(o, notCounted));
  const { econRows, campaigns, adsets, ads, snaps, aliasRows, everyMarket, accountMarkets, familyLabels } = fixed;
  const notOurs = { campaigns: new Set(hiddenCampaigns), accounts: new Set(hiddenAccounts) };
  const accountOfCampaign = new Map(campaigns.flatMap((c) => (c.account ? [[c.metaId, c.account.metaId] as const] : [])));
  const spendRows = wide.spendRows.filter((r) => inDays(r.date) && isOursSpend(r, notOurs, accountOfCampaign));
  // v6 · P11: the markets each product was seen in — all its campaigns and all its orders, the same answer the truth and the ads get
  const markets = productMarkets(
    [...campaigns.map((c) => ({ code: c.productCode ?? NO_PRODUCT, market: campaignMarket(c.parsedMarket, c.account?.market) })), ...everyMarket.map((o) => ({ code: o.productCode, market: o.market }))],
    new Map(econRows.map((e) => [e.productCode, e.market])),
  );
  // U-08: the name a screen writes is Arabic (the OMS name, else an Arabic alias); the code stays beside it
  const labels = productLabels([...econRows, ...[...familyLabels].filter(([code]) => !econRows.some((e) => e.productCode === code)).map(([productCode, name]) => ({ productCode, name }))], aliasRows);
  /** `code|day` for which one market or another has Meta's numbers or the OMS's orders */
  const placed = new Set<string>();

  // ── Meta's archive, per line (a product in a market) and day (the finest level that day has) ──
  const campaignOf = new Map<string, string>(campaigns.map((c) => [c.metaId, c.metaId]));
  for (const s of adsets) campaignOf.set(s.metaId, s.campaign.metaId);
  for (const a of ads) campaignOf.set(a.metaId, a.adSet.campaign.metaId);
  const campaignInfo = new Map(campaigns.map((c) => [c.metaId, { name: c.name, code: c.productCode, market: campaignMarket(c.parsedMarket, c.account?.market), currency: c.account?.currency }]));
  const archive = new Map<string, Ads>();
  /** D198: `day` → the spend (USD) no product could be found for, by the name of its campaign — said by name on the screen, never only inside a total */
  const unlinked = new Map<string, Map<string, number>>();
  /** D359: a line of `unlinked` that is one campaign → its Meta id (so the owner can say «مش إلنا») */
  const unlinkedIds = new Map<string, string>();
  /** `line|day` → currencies of that day's spend with no rate */
  const spendFx = new Map<string, string[]>();
  const byDay = new Map<string, typeof spendRows>();
  for (const r of spendRows) {
    // D201: pushed onto the day's list (it was copied into a new list for every row: thousands of rows a day → millions of copies)
    const key = dayOf(r.date);
    const list = byDay.get(key);
    if (list) list.push(r);
    else byDay.set(key, [r]);
  }
  for (const [day, list] of byDay) {
    const detail = LEVELS.map((l) => list.filter((r) => r.level === l)).find((l) => l.length) ?? [];
    for (const r of detail) {
      const info = campaignInfo.get(campaignOf.get(r.objectId) ?? "");
      // D194: spend whose campaign has no product (a name nobody could read, an ad the structure sync never saw) is NOT dropped — it is the line «صرف بلا منتج», so the totals and the cost of an order stand on everything the accounts spent
      const code = info?.code ?? NO_PRODUCT;
      placed.add(`${code}|${day}`);
      // D219: the part of an account's day no ad explains has no campaign, but it has an account — the country of the account (its link, else its market) is its country; an ad the structure never saw stays «غير مربوط»
      const market = spendRowMarket(info, r.objectId, accountMarkets);
      const k = `${markets.keyOf(code, market)}|${day}`;
      const cur = archive.get(k) ?? { spend: null, impressions: null, clicks: null, purchases: null };
      const dollars = r._sum.spend === null ? null : toUsd(String(r._sum.spend), rowCurrency(r, info?.currency), rates);
      if (!info?.code && dollars?.usd) {
        const names = unlinked.get(day) ?? new Map<string, number>();
        // D202: the part of an account's day that Meta counts and no ad row explains is kept as `residual:<account>` — it has its own words
        const label = info?.name ?? (r.objectId.startsWith("residual:") ? "صرف على الحساب ما تفصّل بإعلان" : `إعلان ما انقرا اسمه (${r.objectId})`);
        names.set(label, (names.get(label) ?? 0) + dollars.usd.toNumber());
        unlinked.set(day, names);
        const campaignId = campaignOf.get(r.objectId);
        if (info?.name && campaignId) unlinkedIds.set(label, campaignId);
      }
      if (dollars && dollars.usd === null) spendFx.set(k, mergeMissing(spendFx.get(k), [dollars.missing!]));
      archive.set(k, { spend: add(cur.spend, dollars?.usd?.toNumber() ?? null), impressions: add(cur.impressions, r._sum.impressions), clicks: add(cur.clicks, r._sum.linkClicks), purchases: add(cur.purchases, r._sum.purchases) });
    }
  }

  // ── the OMS's orders, when nothing was pushed for that product-day ──
  const CONFIRMED = new Set(["confirmed", "shipped", "delivered", "returned"]);
  // D198: the OMS has ONE «canceled» status (and canceled_at, confirmed_at): canceled before it was ever confirmed = rejected (it counts against the confirmation rate); canceled after it was confirmed = cancelled (not in the rate, by the rule of the screen). Neither carries a reason.
  const omsDay = new Map<string, { orders: number; confirmed: number; delivered: number; returned: number; rejected: number; cancelled: number }>();
  /** `line|day` → currencies of that day's delivered orders with no rate (the truth and the profit cannot stand on them) */
  const orderFx = new Map<string, string[]>();
  /** D218: `line|day` → the refused orders of that day by source, and by reason code */
  const refuseDay = new Map<string, { ad: number; offer: number; shipping: number; other: number }>();
  const reasonDay = new Map<string, Map<string, number>>();
  const cameIn = orderRows.filter((o) => o.createdAtOms >= span.gte && o.createdAtOms < span.lt);
  for (const o of cameIn) {
    const day = ammanKey(o.createdAtOms);
    placed.add(`${o.productCode}|${day}`);
    const k = `${markets.keyOf(o.productCode, o.market)}|${day}`;
    const currency = normalizeCurrency(o.currency);
    if (o.status === "delivered" && o.currency && !(currency && rates.has(currency))) orderFx.set(k, mergeMissing(orderFx.get(k), [currency ?? o.currency]));
    const cur = omsDay.get(k) ?? { orders: 0, confirmed: 0, delivered: 0, returned: 0, rejected: 0, cancelled: 0 };
    cur.orders++;
    if (CONFIRMED.has(o.status)) cur.confirmed++;
    if (o.status === "delivered") cur.delivered++;
    if (o.status === "returned") cur.returned++;
    if (o.status === "canceled") (o.confirmedAt ? cur.cancelled++ : cur.rejected++);
    omsDay.set(k, cur);
    // D218: a canceled or returned order, by who its reason points at (the code only; no note, no customer)
    const refusal = refusalOf(o, refusalRules);
    if (refusal) {
      const r = refuseDay.get(k) ?? { ad: 0, offer: 0, shipping: 0, other: 0 };
      r[refusal.source === "unspecified" ? "other" : refusal.source]++;
      refuseDay.set(k, r);
      const codes = reasonDay.get(k) ?? new Map<string, number>();
      codes.set(refusal.code, (codes.get(refusal.code) ?? 0) + 1);
      reasonDay.set(k, codes);
    }
  }

  // D217: the orders the OMS confirmed ON each day (by the day of the confirmation, whenever the order came in) and that are still confirmed or went on; an order with no confirmation time — and a pushed («mcp») one, whose time is made up — counts on the day it came in
  const confirmDay = new Map<string, number>();
  for (const o of orderRows) {
    if (!CONFIRMED.has(o.status)) continue;
    const day = ammanKey(o.method === "mcp" || !o.confirmedAt ? o.createdAtOms : o.confirmedAt);
    if (day < spanFrom || day > to) continue;
    const k = `${markets.keyOf(o.productCode, o.market)}|${day}`;
    confirmDay.set(k, (confirmDay.get(k) ?? 0) + 1);
  }

  // ── the OMS's shipping: orders shipped per day, and how the ones still out stand now ──
  /** `line|day` → orders that left on that day */
  const shipDay = new Map<string, number>();
  /** line → out with the courier now, and out for longer than STUCK_DAYS */
  const outNow = new Map<string, { out: number; stuck: number }>();
  // a pushed («mcp») order carries a made-up ship time, so it says nothing about shipping
  for (const o of orderRows.filter((x) => x.method !== "mcp")) {
    const line = markets.keyOf(o.productCode, o.market);
    if (o.shippedAt) {
      const day = ammanKey(o.shippedAt);
      if (day >= spanFrom && day <= to) {
        placed.add(`${o.productCode}|${day}`);
        shipDay.set(`${line}|${day}`, (shipDay.get(`${line}|${day}`) ?? 0) + 1);
      }
    }
    if (o.status === "shipped") {
      const cur = outNow.get(line) ?? { out: 0, stuck: 0 };
      cur.out++;
      // with no ship date nobody knows how long it has been out
      if (o.shippedAt && now.getTime() - o.shippedAt.getTime() >= STUCK_DAYS * 86_400_000) cur.stuck++;
      outNow.set(line, cur);
    }
  }
  // D198: the days of the window the OMS has orders on and Meta's spend is nowhere in (neither pulled nor pushed) — only judged when Meta has numbers for some day: with none at all the screen already says «ما في صرف»
  const metaDays = new Set<string>([...spendRows.map((r) => dayOf(r.date)), ...pdRows.filter((r) => r.spend !== null).map((r) => dayOf(r.date))]);
  const orderDays = new Map<string, number>();
  for (const o of cameIn) orderDays.set(ammanKey(o.createdAtOms), (orderDays.get(ammanKey(o.createdAtOms)) ?? 0) + 1);
  // D202: a day that at least one account that matters was never pulled for is «ناقص» — whether or not the other accounts had spend that day (before, such a stretch read as a small spend: «+1608%»)
  const missing = await coverageGapOf(today, now).catch(() => null);
  const spendGapIn = (w: { from: string; to: string }): string[] => {
    const noSpend = metaDays.size ? eachDay(w.from, w.to).filter((d) => !metaDays.has(d) && (orderDays.get(d) ?? 0) > 0) : [];
    return missing ? [...new Set([...noSpend, ...missing(w)])].sort() : noSpend;
  };
  /** `line|day` of the order → delivered with no ship date */
  const noShipDate = new Map<string, number>();
  for (const o of cameIn) {
    if (o.status !== "delivered" || o.shippedAt || o.method === "mcp") continue;
    const k = `${markets.keyOf(o.productCode, o.market)}|${ammanKey(o.createdAtOms)}`;
    noShipDate.set(k, (noShipDate.get(k) ?? 0) + 1);
  }

  // ── the product-days Claude pushed ──
  const pd = new Map<string, PD>();
  const unplaced = new Set<string>();
  for (const r of pdRows) {
    const day = dayOf(r.date);
    // a pushed day carries no market: a product in two markets takes it only when nothing else tells that day, on the unknown-market line
    if (markets.isSplit(r.productCode) && placed.has(`${r.productCode}|${day}`)) {
      unplaced.add(r.productCode);
      continue;
    }
    pd.set(`${markets.keyOf(r.productCode, null)}|${day}`, {
      ads: r.spend === null && r.impressions === null && r.linkClicks === null && r.pixelPurchases === null ? null : { spend: num(r.spend), impressions: r.impressions, clicks: r.linkClicks, purchases: r.pixelPurchases },
      ordersIn: r.ordersIn, uniqueCustomers: r.uniqueCustomers, confirmed: r.confirmed, rejected: r.rejected, cancelled: r.cancelled, waiting: r.waiting,
      rejectReasons: (r.rejectReasons as Reason[] | null) ?? [], offers: (r.offerBreakdown as Offer[] | null) ?? [], aov: num(r.aov),
      shippedOrders: r.shippedOrders, shippedPieces: r.shippedPieces, outForDelivery: r.outForDelivery, stuck: r.stuck, delivered: r.delivered, returned: r.returned,
      revenueShipped: num(r.revenueShipped), expectedRevenue: num(r.expectedRevenue), stockUnits: r.stockUnits,
    });
  }

  const econ = new Map(econRows.map((e) => [e.productCode, e]));
  const keys = new Set<string>([...[...pd.keys(), ...archive.keys(), ...omsDay.keys(), ...refuseDay.keys(), ...confirmDay.keys(), ...shipDay.keys()].map((k) => k.split("|")[0]!), ...(to >= today ? outNow.keys() : [])]);

  /** The currencies with no rate among one line's spend, delivered orders and product prices in a window. */
  const missingIn = (key: string, w: { from: string; to: string }) =>
    mergeMissing(econ.get(splitKey(key).code)?.moneyMissing, ...eachDay(w.from, w.to).flatMap((d) => [pd.get(`${key}|${d}`)?.ads ? undefined : spendFx.get(`${key}|${d}`), orderFx.get(`${key}|${d}`)]));

  /** One line over one window: the flows summed, the states as they stood on its latest day. */
  function rawOf(code: string, w: { from: string; to: string }): Raw {
    const out = emptyRaw();
    const reasons: Reason[] = [];
    const offers: Offer[] = [];
    let aovRev = 0;
    let aovOrders = 0;
    for (const d of eachDay(w.from, w.to)) {
      const row = pd.get(`${code}|${d}`);
      if (!row?.ads) out.fxMissing = mergeMissing(out.fxMissing, spendFx.get(`${code}|${d}`));
      const ads = row?.ads ?? archive.get(`${code}|${d}`) ?? null;
      const oms = omsDay.get(`${code}|${d}`);
      if (ads) {
        out.metaSpend = add(out.metaSpend, ads.spend);
        out.impressions = add(out.impressions, ads.impressions);
        out.linkClicks = add(out.linkClicks, ads.clicks);
        out.pixelPurchases = add(out.pixelPurchases, ads.purchases);
      }
      const ordersIn = row?.ordersIn ?? oms?.orders ?? null;
      out.ordersIn = add(out.ordersIn, ordersIn);
      out.uniqueCustomers = add(out.uniqueCustomers, row?.uniqueCustomers ?? null);
      out.confirmed = add(out.confirmed, row?.confirmed ?? oms?.confirmed ?? null);
      // D217: only the OMS's own — a day it has orders on and none confirmed is zero, a day it knows nothing of is not known
      out.confirmedDay = add(out.confirmedDay, confirmDay.get(`${code}|${d}`) ?? (oms ? 0 : null));
      // D218: only the OMS's own — a day it has orders on and none refused is zero; a day it knows nothing of is not known
      const refused = refuseDay.get(`${code}|${d}`);
      out.refusedAd = add(out.refusedAd, refused?.ad ?? (oms ? 0 : null));
      out.refusedOffer = add(out.refusedOffer, refused?.offer ?? (oms ? 0 : null));
      out.refusedShipping = add(out.refusedShipping, refused?.shipping ?? (oms ? 0 : null));
      out.refusedOther = add(out.refusedOther, refused?.other ?? (oms ? 0 : null));
      // the reasons of the OMS's refused orders say «أكتر أسباب الرفض» when nobody pushed theirs for the day
      if (!row?.rejectReasons?.length) for (const [rc, n] of reasonDay.get(`${code}|${d}`) ?? []) reasons.push({ reason: reasonWords(rc), count: n });
      out.rejected = add(out.rejected, row?.rejected ?? oms?.rejected ?? null);
      out.cancelled = add(out.cancelled, row?.cancelled ?? oms?.cancelled ?? null);
      out.shippedOrders = add(out.shippedOrders, row?.shippedOrders ?? shipDay.get(`${code}|${d}`) ?? null);
      out.shippedPieces = add(out.shippedPieces, row?.shippedPieces ?? null);
      out.delivered = add(out.delivered, row?.delivered ?? oms?.delivered ?? null);
      out.returned = add(out.returned, row?.returned ?? oms?.returned ?? null);
      out.revenueShipped = add(out.revenueShipped, row?.revenueShipped ?? null);
      out.expectedRevenuePushed = add(out.expectedRevenuePushed, row?.expectedRevenue ?? null);
      reasons.push(...(row?.rejectReasons ?? []));
      offers.push(...(row?.offers ?? []));
      if (row?.aov != null && ordersIn) {
        aovRev += row.aov * ordersIn;
        aovOrders += ordersIn;
      } else if (row?.offers.length && row.offers.every((o) => o.revenue !== undefined)) {
        aovRev += row.offers.reduce((s, o) => s + (o.revenue ?? 0), 0);
        aovOrders += row.offers.reduce((s, o) => s + o.orders, 0);
      }
      // states: the newest reading wins (the days are walked in order)
      if (row?.waiting != null) out.waiting = row.waiting;
      if (row?.outForDelivery != null) out.outForDelivery = row.outForDelivery;
      if (row?.stuck != null) out.stuck = row.stuck;
      if (row?.stockUnits != null) out.stockUnits = row.stockUnits;
    }
    // how the orders stand now: only for a window that reaches today, and only when nobody pushed a reading
    const standing = w.to >= today ? outNow.get(code) : undefined;
    if (standing) {
      out.outForDelivery ??= standing.out;
      out.stuck ??= standing.stuck;
    }
    // pieces summed over days where some shipments have no quantity would be too few: unknown
    if (eachDay(w.from, w.to).some((d) => shipDay.has(`${code}|${d}`) && pd.get(`${code}|${d}`)?.shippedPieces == null)) out.shippedPieces = null;
    const gap = spendGapIn(w).filter((d) => (omsDay.get(`${code}|${d}`)?.orders ?? 0) > 0);
    if (gap.length) out.spendGapDays = gap;
    out.aovRevenue = aovOrders ? aovRev : null;
    out.aovOrders = aovOrders || null;
    out.rejectReasons = reasons;
    out.offers = offers;
    out.noEconomics = !markets.isHome(splitKey(code).code, markets.marketOfKey(code)) || !!econ.get(splitKey(code).code)?.moneyMissing;
    return sumRaw([out]);
  }

  const ctxOf = (code: string, upTo: string): { ctx: Ctx; cover: number | null } => {
    let delivered = 0;
    let returned = 0;
    for (const d of eachDay(addDays(upTo, -29), upTo)) {
      const row = pd.get(`${code}|${d}`);
      delivered += row?.delivered ?? 0;
      returned += row?.returned ?? 0;
    }
    let pieces = 0;
    let anyPieces = false;
    for (const d of eachDay(addDays(upTo, -6), upTo)) {
      const v = pd.get(`${code}|${d}`)?.shippedPieces;
      if (v != null) {
        pieces += v;
        anyPieces = true;
      }
    }
    const product = splitKey(code).code;
    // the economics and the stock belong to the product's home market, never to another one — and prices with no rate are not read
    const e = markets.isHome(product, markets.marketOfKey(code)) && !econ.get(product)?.moneyMissing ? econ.get(product) : undefined;
    const snap = markets.keyOf(product, markets.homeOf(product)) === code ? snaps.find((s) => s.productCode === product) : undefined;
    return {
      ctx: { fx, deliveryRate: delivered + returned > 0 ? delivered / (delivered + returned) : null, econ: e ? { unitCost: Number(e.unitCost), deliveryFee: Number(e.deliveryFee), returnFee: Number(e.returnFee) } : null, piecesPerDay: anyPieces ? pieces / 7 : null },
      cover: snap ? Number(snap.daysCover) : null,
    };
  };

  const deliveredNoShipDate = (code: string, w: { from: string; to: string }) => eachDay(w.from, w.to).reduce((n, d) => n + (noShipDate.get(`${code}|${d}`) ?? 0), 0);

  /** D198: the campaigns whose spend has no product in a window, the biggest first (their sum is the line «صرف بلا منتج») */
  const noProductIn = (w: { from: string; to: string }): NoProductSpend[] => {
    const sum = new Map<string, number>();
    for (const d of eachDay(w.from, w.to)) for (const [name, usd] of unlinked.get(d) ?? []) sum.set(name, (sum.get(name) ?? 0) + usd);
    return [...sum].map(([name, spend]) => ({ ...(unlinkedIds.has(name) ? { id: unlinkedIds.get(name)! } : {}), name, spend: Math.round(spend * 100) / 100 })).filter((x) => x.spend > 0).sort((a, b) => b.spend - a.spend);
  };

  /** D218: the spend and the orders of the lines no country of the site holds (the market is unknown, or a code the book does not have) — said on its own line, never dropped */
  const unlinkedIn = (w: { from: string; to: string }): { spend: number; orders: number } => {
    let spend = 0;
    let orders = 0;
    for (const k of keys) {
      if (isLinked(markets.marketOfKey(k), heldCountries)) continue;
      const set = computeSet(rawOf(k, w), ctxOf(k, w.to).ctx);
      spend += set.spend ?? 0;
      orders += set.ordersIn ?? 0;
    }
    return { spend: Math.round(spend * 100) / 100, orders };
  };

  return { rules, fx, econ, labels, keys, markets, unplaced, missingIn, rawOf, ctxOf, deliveredNoShipDate, noProductIn, spendGapIn, unlinkedIn, countriesHeld: heldCountries.size > 0 };
}

export interface NumbersQuery {
  d?: string | null;
  from?: string | null;
  to?: string | null;
  /** one market (SY · JO · …); anything else is every market */
  market?: string | null;
  /** «اليوم لهلق»: the earlier window is not shown, so what only IT is missing (a rate for its days) is not told either */
  noPrev?: boolean;
}

async function loadNumbersRaw(q: NumbersQuery, now = new Date()): Promise<NumbersData> {
  const range = parseRange(q, now);
  const market = isMarketCode(q.market) ? q.market : null;
  if (isDemo(process.env)) return demoNumbers(range, market);

  const prevW = previousRange(range);
  const baseW = baselineWindow(range);
  const spanFrom = [prevW.from, baseW.from, addDays(range.to, -29)].sort()[0]!;
  const { rules, fx, labels, keys, markets, unplaced, missingIn, rawOf, ctxOf, deliveredNoShipDate, noProductIn, spendGapIn, unlinkedIn, countriesHeld } = await gather(spanFrom, range.to, now);

  const factor = range.days / baseW.days;
  const parts = [...keys].filter((k) => !market || markets.marketOfKey(k) === market).map((code) => {
    const { ctx, cover } = ctxOf(code, range.to);
    const cur = rawOf(code, range);
    const prev = rawOf(code, prevW);
    const avg = scaleFlows(rawOf(code, baseW), factor);
    const set = computeSet(cur, ctx);
    // the stock's days of cover: from the pieces shipped a day, else the reading somebody pushed
    if (set.stockCover === null && cover !== null) set.stockCover = cover;
    const has = [cur, prev, avg].some((r) => r.metaSpend !== null || !!r.fxMissing?.length || r.ordersIn !== null || r.shippedOrders !== null || r.outForDelivery !== null);
    return { code, ctx, cur, prev, avg, set, setPrev: computeSet(prev, ctx), setAvg: computeSet(avg, ctx), has };
  });

  const shown = parts.filter((p) => p.has).sort((a, b) => (b.set.spend ?? 0) - (a.set.spend ?? 0) || (b.set.ordersIn ?? 0) - (a.set.ordersIn ?? 0));
  const products: ProductNumbers[] = shown.map((p) => ({
    code: splitKey(p.code).code,
    key: p.code,
    market: markets.marketOfKey(p.code),
    split: markets.isSplit(splitKey(p.code).code),
    name: marketName(nameOf(labels, splitKey(p.code).code), p.code, markets),
    current: p.set,
    prev: p.setPrev,
    avg7: p.setAvg,
    rejectReasons: topReasons(p.cur.rejectReasons, 3),
    offers: p.cur.offers,
    // what the screen colours with: the product's own line, else the owner's «كل المنتجات» line (display only — the night round still reads the product's own line)
    breakeven: breakevenShownOf(rules, splitKey(p.code).code),
    stockUrgency: coverUrgency(p.set.stockCover, rules.stock),
    hasData: p.cur.metaSpend !== null || !!p.cur.fxMissing?.length || p.cur.ordersIn !== null || p.cur.shippedOrders !== null || p.cur.outForDelivery !== null,
  }));
  const whole = (pick: "cur" | "prev" | "avg", setOf: "set" | "setPrev" | "setAvg") => totalSet(shown.map((p) => ({ raw: p[pick], set: p[setOf], piecesPerDay: p.ctx.piecesPerDay })), fx);
  return {
    demo: false,
    range,
    label: rangeLabel(range),
    totals: { current: whole("cur", "set"), prev: whole("prev", "setPrev"), avg7: whole("avg", "setAvg") },
    products,
    target: rules.targetCost,
    stockLevels: rules.stock,
    rulesMissing: rules.targetCost === null || !Object.keys(rules.breakeven).length,
    market,
    missingRates: mergeMissing(...parts.flatMap((p) => (q.noPrev ? [p.cur.fxMissing, missingIn(p.code, range)] : [p.cur.fxMissing, p.prev.fxMissing, missingIn(p.code, range), missingIn(p.code, prevW)]))),
    unplacedPushed: [...unplaced].map((code) => nameOf(labels, code)),
    deliveredNoShipDate: parts.reduce((n, p) => n + deliveredNoShipDate(p.code, range), 0),
    noProduct: noProductIn(range),
    spendGapDays: spendGapIn(range),
    prevSpendGapDays: spendGapIn(prevW),
    unlinked: countriesHeld ? unlinkedIn(range) : { spend: 0, orders: 0 },
  };
}

// ───────────────────────────── the line, day by day (P6) ─────────────────────────────

/** How many days the lines of the tiles and the big chart cover. */
export const SERIES_DAYS = 30;

/**
 * The day-by-day line of several metrics at once (docs/rebuild-v6/04-numbers.md §4): `days` values for each, the oldest first, the last one YESTERDAY — an unfinished day is never drawn. One read of the
 * tables for all of it (`gather` runs once for the whole stretch and the 30 days each day's delivery rate looks back over), then `computeSet` per day over those same rows: it is never 30 queries.
 * A day with no number is null (a gap in the line), never a zero. With `product`, the line of that product alone; without, of all of them together.
 */
export async function loadSeriesMany(keys: readonly MetricKey[], opts: { days?: number; /** a line's key: the code, or `CODE@MM` */ product?: string; market?: string | null; now?: Date } = {}): Promise<Record<MetricKey, (number | null)[]>> {
  const now = opts.now ?? new Date();
  const days = opts.days ?? SERIES_DAYS;
  const to = addDays(ammanKey(now), -1);
  const out = Object.fromEntries(METRIC_KEYS.map((k) => [k, [] as (number | null)[]])) as Record<MetricKey, (number | null)[]>;
  if (isDemo(process.env)) {
    for (const k of keys) out[k] = demoSeries(k, to, days, now);
    return forViewer(out);
  }
  const first = addDays(to, -(days - 1));
  const g = await gather(addDays(first, -29), to, now);
  const market = isMarketCode(opts.market) ? opts.market : null;
  const codes = [...g.keys].filter((c) => (!opts.product || c === opts.product) && (!market || g.markets.marketOfKey(c) === market));
  const sets = new Map<string, NumbersSet | null>();
  for (const day of eachDay(first, to)) {
    const parts = codes
      .map((code) => {
        const { ctx } = g.ctxOf(code, day);
        const raw = g.rawOf(code, { from: day, to: day });
        const has = raw.metaSpend !== null || !!raw.fxMissing?.length || raw.ordersIn !== null || raw.shippedOrders !== null;
        return { raw, ctx, has };
      })
      .filter((p) => p.has)
      .map((p) => ({ raw: p.raw, set: computeSet(p.raw, p.ctx), piecesPerDay: p.ctx.piecesPerDay }));
    sets.set(day, parts.length === 0 ? null : opts.product ? parts[0]!.set : totalSet(parts, g.fx));
  }
  for (const k of keys) out[k] = seriesOf(k, to, days, (d) => sets.get(d) ?? null, now);
  return forViewer(out);
}

/** The line of one metric: `days` values, the oldest first. */
export async function loadSeries(key: MetricKey, days = SERIES_DAYS, product?: string, now?: Date, market?: string | null): Promise<(number | null)[]> {
  return (await loadSeriesMany([key], { days, ...(product ? { product } : {}), ...(now ? { now } : {}), ...(market ? { market } : {}) }))[key];
}

/** The demo's line: the demo's own figure with a gentle wobble, so a demo screen has a line to draw. Real sites never reach this. */
function demoSeries(key: MetricKey, to: string, days: number, now: Date): (number | null)[] {
  const base = valueOf(key, demoNumbers({ key: "custom", from: to, to, days: 1 }, null).totals.current, 1);
  const list = eachDay(addDays(to, -(days - 1)), to);
  if (base === null) return list.map(() => null);
  return list.map((d, i) => {
    const wobble = 1 + 0.12 * Math.sin(i / 2.3) + 0.05 * Math.cos(i * 1.7);
    return key === "costPerConfirmed" && d > matureThrough(now) ? null : Math.round(base * wobble * 100) / 100;
  });
}

// ───────────────────────────── the demo: the same arithmetic over made-up counts ─────────────────────────────

function demoNumbers(range: Range, market: string | null): NumbersData {
  const rules: CampaignRules = readRules({ targetCost: 3, breakeven: { TRF01: 4.5, TIN01: 6 } });
  const fx = 0.01;
  const mk = (scale: number, x: Partial<Raw>): Raw => scaleFlows({ ...emptyRaw(), ...x }, scale);
  const all = [
    { code: "TRF01", name: "ماء الكمأة", ctx: { fx, deliveryRate: 0.78, econ: { unitCost: 2.2, deliveryFee: 2.5, returnFee: 0 }, piecesPerDay: 30 } as Ctx, raw: { metaSpend: 118, impressions: 26_000, linkClicks: 520, pixelPurchases: 44, ordersIn: 38, uniqueCustomers: 36, confirmed: 27, rejected: 5, cancelled: 2, waiting: 6, shippedOrders: 24, shippedPieces: 33, delivered: 11, returned: 2, outForDelivery: 15, stuck: 1, revenueShipped: 520, aovRevenue: 912, aovOrders: 38, stockUnits: 540, offers: [{ offer: "قطعة", orders: 26, pieces: 1 }, { offer: "2 + هدية", orders: 12, pieces: 3, revenue: 330 }], rejectReasons: [{ reason: "رقم غلط", count: 3 }, { reason: "غيّر رأيه", count: 2 }] } as Partial<Raw> },
    { code: "TIN01", name: "قطرة طنين الأذن", ctx: { fx, deliveryRate: 0.7, econ: { unitCost: 2.6, deliveryFee: 2.5, returnFee: 1 }, piecesPerDay: 14 } as Ctx, raw: { metaSpend: 64, impressions: 15_000, linkClicks: 270, pixelPurchases: 19, ordersIn: 11, uniqueCustomers: 11, confirmed: 7, rejected: 3, cancelled: 0, waiting: 1, shippedOrders: 9, shippedPieces: 10, delivered: 4, returned: 2, outForDelivery: 5, stuck: 0, revenueShipped: 160, aovRevenue: 198, aovOrders: 11, stockUnits: 60, offers: [{ offer: "قطعة", orders: 11, pieces: 1 }], rejectReasons: [{ reason: "سعر", count: 2 }] } as Partial<Raw> },
  ];
  // the demo's two products sell in Syria
  const demo = !market || market === "SY" ? all : [];
  const sets = (scale: number) => demo.map((p) => ({ raw: mk(scale, p.raw), set: computeSet(mk(scale, p.raw), p.ctx), piecesPerDay: p.ctx.piecesPerDay }));
  // the flows of a longer range are that many days' worth (the states — waiting, stock — stay as they are)
  const [cur, prev, avg] = [sets(range.days), sets(1.06 * range.days), sets(0.97 * range.days)];
  const products: ProductNumbers[] = demo.map((p, i) => ({
    code: p.code, key: p.code, market: "SY", name: p.name, current: cur[i]!.set, prev: prev[i]!.set, avg7: avg[i]!.set, rejectReasons: topReasons(cur[i]!.raw.rejectReasons, 3), offers: cur[i]!.raw.offers,
    breakeven: breakevenShownOf(rules, p.code), stockUrgency: coverUrgency(cur[i]!.set.stockCover, rules.stock), hasData: true,
  }));
  return { demo: true, range, label: rangeLabel(range), totals: { current: totalSet(cur, fx), prev: totalSet(prev, fx), avg7: totalSet(avg, fx) }, products, target: 3, stockLevels: rules.stock, rulesMissing: false, market, missingRates: [], unplacedPushed: [], deliveredNoShipDate: 0 };
}

/** loadNumbers for a screen: without `money.view` no profit, margin, product cost or break-even leaves the server (docs/rebuild/05-permissions.md §3). */
export const loadNumbers = async (...a: Parameters<typeof loadNumbersRaw>) => forViewer(await loadNumbersRaw(...a));
