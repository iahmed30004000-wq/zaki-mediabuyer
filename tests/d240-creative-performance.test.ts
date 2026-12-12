/**
 * D240 · the creative-performance door (docs/CREATIVE_PERFORMANCE_CONTRACT_AR.md): one row per ad per day for EVERY ad, the page «الإعلانات»'s own numbers, the break-even of each product
 * and the owner's judging settings. The builder is pure; the loader and the route run on a stand-in database (rows WITH customer and token columns on purpose: the answer must stay clean).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";
import { assembleTable, type SCampaign } from "@/lib/ads-table";
import { buildCreativePerformance, type CpAd, type CpOrder } from "@/core/creative-performance";
import { DEFAULT_RULES, type CampaignRules } from "@/core/rules-v2";
import type { InsightRow } from "@/core/ads-table";
import { toProduct } from "@/lib/source";
import { parseRange } from "@/core/dates";

const h = vi.hoisted(() => ({
  db: null as unknown as Record<string, any>,
  ads: [] as any[],
  insights: [] as any[],
  orders: [] as any[],
  econ: [] as any[],
  settings: {} as Record<string, unknown>,
}));

vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  h.db = Object.assign(base, {
    ad: { findMany: async () => h.ads },
    insightDaily: { findMany: async (a: any) => h.insights.filter((r) => r.level === a.where.level && r.date >= a.where.date.gte && r.date <= a.where.date.lte) },
    attributedOrder: { findMany: async (a: any) => h.orders.filter((o) => !o.isFake && o.createdAtOms >= a.where.createdAtOms.gte && o.createdAtOms < a.where.createdAtOms.lt) },
    productEconomics: { findMany: async () => h.econ },
  });
  return { db: h.db };
});
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] ?? null }));
vi.mock("@/server/money", () => ({
  loadProductMarkets: async () => ({ isHome: () => true }),
  // a row in EGP has no rate; everything else is dollars as it stands
  spendConverter: async () => ({ usd: (r: { spend: unknown; currency?: string | null }) => (r.currency === "EGP" && Number(r.spend) !== 0 ? { usd: null, missing: "EGP" } : { usd: new Decimal(String(r.spend)), missing: null }) }),
}));

import { hashToken } from "@/server/api-token";
import { GET } from "@/app/api/v1/vp/creative-performance/route";

const NOW = new Date("2026-12-10T12:00:00Z");
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const econ = { productCode: "TRF01", name: "x", market: "SY", price: "30", unitCost: "8", deliveryFee: "3", returnFee: "2", codFeePct: "0.02", confirmCost: "0.5", stockDays: null, source: "estimate", moneyMissing: null };

// ───────────────────────────── the facts: three ads, five days ─────────────────────────────

const ADS: CpAd[] = [
  { id: "a1", name: "CR00147_H07_HER_LP1", adSetId: "s1", campaignId: "c1", creativeCode: "CR00147", country: "SY", productCode: "TRF01" },
  { id: "a2", name: "CR00148_H01_HER_LP1", adSetId: "s1", campaignId: "c1", creativeCode: "CR00148", country: "SY", productCode: "TRF01" },
  { id: "a3", name: "CR00200_H02_BEN_LP2", adSetId: "s2", campaignId: "c2", creativeCode: null, country: "JO", productCode: "TIN01" },
];
const ins = (id: string, day: string, spend: number, purchases: number, extra: Partial<InsightRow> = {}): InsightRow => ({ level: "ad", id, day, spend, impressions: 1000, clicks: 20, purchases, v3s: 300, thru: 100, conversations: 0, frequency: 1.4, ...extra });
const MS = 86_400_000;
const NOW_MS = NOW.getTime();
// matureAt in the past = old enough for the OMS to have decided
const ord = (adId: string, day: string, status: string, mature = true, cash = false): CpOrder => ({ adId, adSetId: null, campaignId: null, day, status, matureAt: NOW_MS + (mature ? -MS : MS), messaging: false, refusal: null, cashCollected: cash });
const INSIGHTS: InsightRow[] = [
  ins("a1", "2026-12-06", 10, 2),
  ins("a1", "2026-12-07", 20.5, 5),
  ins("a1", "2026-12-08", 15, 0),
  ins("a2", "2026-12-07", 8, 1),
  ins("a2", "2026-12-08", 7, 0, { fxMissing: "EGP", spend: 0 }),
  ins("a3", "2026-12-07", 4, 1),
];
const ORDERS: CpOrder[] = [
  ord("a1", "2026-12-06", "delivered", true, true),
  ord("a1", "2026-12-06", "confirmed"),
  ord("a1", "2026-12-06", "new", false),
  ord("a1", "2026-12-07", "delivered", true, false),
  ord("a1", "2026-12-07", "returned"),
  ord("a1", "2026-12-07", "canceled"),
  ord("a1", "2026-12-09", "confirmed"), // an order on a day with no Meta row: still a row
  ord("a3", "2026-12-07", "shipped"),
  ord("zz", "2026-12-07", "delivered", true, true), // an ad the site does not hold: never a row
];
const PRODUCTS = [toProduct(econ)];
const RULES: CampaignRules = { ...DEFAULT_RULES, realCostFactor: 1.2, targetCost: 3, breakeven: { TRF01: 4.5 } };
const build = (over: Partial<Parameters<typeof buildCreativePerformance>[0]> = {}) =>
  buildCreativePerformance({ ads: ADS, insights: INSIGHTS, orders: ORDERS, products: PRODUCTS, rules: RULES, from: "2026-12-05", to: "2026-12-09", nowMs: NOW_MS, ...over });
const rowOf = (r: ReturnType<typeof build>, ad: string, day: string) => r.rows.find((x) => x.ad_id === ad && x.date === day);

describe("the rows: every ad, every day that has a Meta row or an order", () => {
  it("gives a row per (ad, day) with its ids, its names and its country and product", () => {
    const r = build();
    expect(r.rows.map((x) => `${x.ad_id}@${x.date}`)).toEqual(["a1@2026-12-06", "a1@2026-12-07", "a2@2026-12-07", "a3@2026-12-07", "a1@2026-12-08", "a2@2026-12-08", "a1@2026-12-09"].sort((a, b) => a.split("@")[1]!.localeCompare(b.split("@")[1]!) || a.localeCompare(b)));
    expect(rowOf(r, "a1", "2026-12-06")).toMatchObject({ adset_id: "s1", campaign_id: "c1", ad_name: "CR00147_H07_HER_LP1", creative_code: "CR00147", country: "SY", product_code: "TRF01" });
    expect(rowOf(r, "a3", "2026-12-07")).toMatchObject({ country: "JO", product_code: "TIN01", creative_code: null });
  });
  it("is the page's money: spend with the card fee, Meta's own beside it, the pixel's cost and the owner's factor on top", () => {
    const row = rowOf(build(), "a1", "2026-12-07")!;
    expect(row.meta_spend_usd).toBe(20.5);
    expect(row.spend_usd).toBe(20.71); // 20.5 × 1.01
    expect(row.results).toBe(5);
    expect(row.pixel_cost).toBe(4.14); // 20.71 ÷ 5
    expect(row.real_cost).toBe(4.97); // 4.14 × 1.2
    expect(row).toMatchObject({ impressions: 1000, video3s: 300 });
  });
  it("counts the OMS orders of the day: mature confirmed, delivered, and delivered with cash", () => {
    const r = build();
    expect(rowOf(r, "a1", "2026-12-06")).toMatchObject({ orders: 3, mature_orders: 2, confirmed: 2, delivered: 1, collected: 1 });
    expect(rowOf(r, "a1", "2026-12-07")).toMatchObject({ orders: 3, confirmed: 2, delivered: 1, collected: 0 }); // delivered + returned; the canceled one is not confirmed
    expect(rowOf(r, "a3", "2026-12-07")).toMatchObject({ orders: 1, confirmed: 1, delivered: 0 });
  });
  it("keeps a day with orders and no Meta row, with every Meta figure null — never a zero", () => {
    const row = rowOf(build(), "a1", "2026-12-09")!;
    expect(row).toMatchObject({ orders: 1, confirmed: 1, spend_usd: null, meta_spend_usd: null, impressions: null, video3s: null, results: null, pixel_cost: null, real_cost: null, rate_missing: null });
  });
  it("has no pixel cost without a Purchase, and no money at all when the currency has no rate", () => {
    const r = build();
    expect(rowOf(r, "a1", "2026-12-08")).toMatchObject({ spend_usd: 15.15, results: 0, pixel_cost: null, real_cost: null });
    expect(rowOf(r, "a2", "2026-12-08")).toMatchObject({ spend_usd: null, meta_spend_usd: null, pixel_cost: null, real_cost: null, rate_missing: "EGP", impressions: 1000 });
  });
  it("leaves out days outside the window and ads the site does not hold", () => {
    const r = build({ from: "2026-12-07", to: "2026-12-07" });
    expect(new Set(r.rows.map((x) => x.date))).toEqual(new Set(["2026-12-07"]));
    expect(r.rows.some((x) => x.ad_id === "zz")).toBe(false);
  });
  it("drops an ad name that looks like a phone or a secret, never cleans it", () => {
    const r = build({ ads: [{ ...ADS[0]!, name: "ad 0791234567" }], insights: [ins("a1", "2026-12-06", 1, 1)], orders: [] });
    expect(r.rows[0]!.ad_name).toBeNull();
  });
  it("carries only the contract's keys: no customer field can ride along", () => {
    const [row] = build().rows;
    expect(Object.keys(row!).sort()).toEqual(
      ["ad_id", "ad_name", "adset_id", "campaign_id", "collected", "confirmed", "country", "creative_code", "date", "delivered", "impressions", "mature_orders", "meta_spend_usd", "orders", "pixel_cost", "product_code", "rate_missing", "real_cost", "results", "spend_usd", "video3s"].sort(),
    );
  });
});

describe("the products and the judging settings", () => {
  it("gives the owner's break-even per product, null until he types it, and the economics beside it", () => {
    const { products } = build();
    expect(products.find((p) => p.product_code === "TRF01")).toMatchObject({ break_even_usd: 4.5, economics_estimated: true });
    expect(products.find((p) => p.product_code === "TRF01")!.economics_margin_usd).toEqual(expect.any(Number));
    expect(products.find((p) => p.product_code === "TIN01")).toEqual({ product_code: "TIN01", home_market: null, break_even_usd: null, economics_margin_usd: null, target_order_cost_usd: null, economics_estimated: null });
  });
  it("says which market the economics are for, and that the owner's settings were never saved", () => {
    expect(build().products.find((p) => p.product_code === "TRF01")!.home_market).toBe("SY");
    expect(build({ rulesSaved: false }).judge.rules_saved).toBe(false);
  });
  it("gives no economics while the product's money is unknown", () => {
    const { products } = build({ products: [toProduct({ ...econ, moneyMissing: "EGP" })] });
    expect(products.find((p) => p.product_code === "TRF01")).toMatchObject({ break_even_usd: 4.5, economics_margin_usd: null, target_order_cost_usd: null });
  });
  it("hands over the settings the owner's judgement uses", () => {
    expect(build().judge).toEqual({ rules_saved: true, real_cost_factor: 1.2, judge_days: DEFAULT_RULES.judgeDays, ignore_first_day: true, target_cost_usd: 3, adset_pause_days: DEFAULT_RULES.adsetPauseDays, ad_spend_zero_sales_usd: null, ad_spend_one_sale_usd: null, ad_days_above_breakeven: DEFAULT_RULES.ad.daysAboveBreakeven });
  });
});

// ───────────────────────────── the proof: the page says the same ─────────────────────────────

describe("the numbers are the page «الإعلانات»'s for the same ads and days", () => {
  const campaigns: SCampaign[] = [
    { id: "c1", name: "c1", status: "active", market: "SY", productCode: "TRF01", stage: null, namingOk: true, budget: null, start: null, adsets: [{ id: "s1", name: "s1", status: "active", pageCode: null, budget: null, start: null, ads: [{ id: "a1", name: "a1", status: "active", start: null }, { id: "a2", name: "a2", status: "active", start: null }] }] },
    { id: "c2", name: "c2", status: "active", market: "JO", productCode: "TIN01", stage: null, namingOk: true, budget: null, start: null, adsets: [{ id: "s2", name: "s2", status: "active", pageCode: null, budget: null, start: null, ads: [{ id: "a3", name: "a3", status: "active", start: null }] }] },
  ];
  const range = parseRange({ d: "custom", from: "2026-12-05", to: "2026-12-09" }, NOW);
  const table = assembleTable({ demo: false, products: PRODUCTS, campaigns, insights: INSIGHTS, orders: ORDERS.filter((o) => o.adId !== "zz") }, range, NOW, { fx: 0.01, testLimit: 0.2, stepPct: 0.2, target: null, breakeven: () => null, rulesMissing: false });
  const adRows = table.rows.flatMap((c) => c.children.flatMap((s) => s.children));
  const sum = (ad: string, f: (r: ReturnType<typeof build>["rows"][number]) => number | null) => build().rows.filter((r) => r.ad_id === ad).reduce((n, r) => n + (f(r) ?? 0), 0);

  it("counts: Purchase events, orders, confirmed and delivered add up to the page's for every ad", () => {
    expect(adRows.map((a) => a.id).sort()).toEqual(["a1", "a2", "a3"]);
    for (const a of adRows) {
      expect(sum(a.id, (r) => r.results), `${a.id} results`).toBe(a.m.pixel ?? 0);
      expect(sum(a.id, (r) => r.orders), `${a.id} orders`).toBe(a.counts?.orders ?? 0);
      expect(sum(a.id, (r) => r.confirmed), `${a.id} confirmed`).toBe(a.counts?.confirmed ?? 0);
      expect(sum(a.id, (r) => r.delivered), `${a.id} delivered`).toBe(a.counts?.delivered ?? 0);
      expect(sum(a.id, (r) => r.impressions), `${a.id} impressions`).toBe(a.counts?.impressions ?? 0);
    }
  });
  it("money: the days' spend adds up to the page's spend (cents of rounding apart), and its cost is the ratio of the sums", () => {
    for (const a of adRows.filter((x) => x.id !== "a2")) {
      expect(Math.abs(sum(a.id, (r) => r.spend_usd) - (a.m.spend ?? 0)), `${a.id} spend`).toBeLessThan(0.02);
      const spend = sum(a.id, (r) => r.spend_usd);
      const results = sum(a.id, (r) => r.results);
      if (a.m.cpaPixel !== null) expect(Math.abs(spend / results - a.m.cpaPixel), `${a.id} pixel cost`).toBeLessThan(0.02);
    }
  });
  it("a day with orders and no Meta row is a dash on the page and nulls in the door", () => {
    const a1 = adRows.find((a) => a.id === "a1")!;
    const day = parseRange({ d: "custom", from: "2026-12-09", to: "2026-12-09" }, NOW);
    const one = assembleTable({ demo: false, products: PRODUCTS, campaigns, insights: INSIGHTS, orders: ORDERS.filter((o) => o.adId !== "zz") }, day, NOW, { fx: 0.01, testLimit: 0.2, stepPct: 0.2, target: null, breakeven: () => null, rulesMissing: false });
    const page = one.rows.flatMap((c) => c.children.flatMap((s) => s.children)).find((a) => a.id === "a1")!;
    const mine = rowOf(build(), "a1", "2026-12-09")!;
    expect(page.m.spend).toBeNull();
    expect(page.m.pixel).toBeNull();
    expect(mine.spend_usd).toBeNull();
    expect(mine.results).toBeNull();
    expect(page.counts?.orders).toBe(mine.orders);
    expect(page.counts?.confirmed).toBe(mine.confirmed);
    expect(a1.counts?.orders).toBeGreaterThan(0);
  });
  it("one day of the page is one row of the door: spend, Purchase events, orders, confirmed, delivered, cost per pixel Purchase", () => {
    const day = parseRange({ d: "custom", from: "2026-12-07", to: "2026-12-07" }, NOW);
    const one = assembleTable({ demo: false, products: PRODUCTS, campaigns, insights: INSIGHTS, orders: ORDERS.filter((o) => o.adId !== "zz") }, day, NOW, { fx: 0.01, testLimit: 0.2, stepPct: 0.2, target: null, breakeven: () => null, rulesMissing: false });
    for (const a of one.rows.flatMap((c) => c.children.flatMap((s) => s.children))) {
      const mine = rowOf(build(), a.id, "2026-12-07");
      if (!mine) continue;
      expect(mine.spend_usd, `${a.id} spend`).toBe(a.m.spend);
      expect(mine.results, `${a.id} results`).toBe(a.m.pixel);
      expect(mine.pixel_cost, `${a.id} pixel cost`).toBe(a.m.cpaPixel);
      expect(mine.orders, `${a.id} orders`).toBe(a.counts?.orders);
      expect(mine.confirmed, `${a.id} confirmed`).toBe(a.counts?.confirmed);
      expect(mine.delivered, `${a.id} delivered`).toBe(a.counts?.delivered);
    }
  });
  it("a hole in the rates is a dash on the page and a null with its currency in the door — for the same ad", () => {
    const a2 = adRows.find((a) => a.id === "a2")!;
    expect(a2.m.spend).toBeNull();
    expect(build().rows.filter((r) => r.ad_id === "a2").some((r) => r.rate_missing === "EGP" && r.spend_usd === null)).toBe(true);
  });
});

// ───────────────────────────── the door ─────────────────────────────

const URL_ = "https://mb.test/api/v1/vp/creative-performance";
const mint = async (scopes: string[]) => {
  const plain = `mbs_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  await h.db.apiToken.create({ data: { name: "t", scopes, tokenHash: hashToken(plain), prefix: plain.slice(0, 10) } });
  return plain;
};
const call = (token: string | null, qs = "since=2026-12-06&until=2026-12-08") => GET(new Request(`${URL_}?${qs}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));

const row = (adId: string, name: string, extra: Record<string, unknown> = {}) => ({
  metaId: adId,
  name,
  creativeCode: "CR00147",
  adSet: { metaId: "s1", campaign: { metaId: "c1", productCode: "TRF01", parsedMarket: "SY", account: { market: "SY" } } },
  ...extra,
});
const mday = (id: string, day: string, spend: string, purchases: number, extra: Record<string, unknown> = {}) => ({ level: "ad", objectId: id, date: D(day), spend, currency: "USD", source: "api", impressions: 1000, linkClicks: 20, purchases, video3s: 300, thruplays: 100, conversations: 0, frequency: "1.4", ...extra });
const morder = (adId: string, at: string, status: string, extra: Record<string, unknown> = {}) => ({ adId, adSetId: "s1", campaignId: "c1", createdAtOms: new Date(at), status, matureAt: new Date("2026-12-01T00:00:00Z"), channel: "website", rejectionReason: null, returnReason: null, collected: null, isFake: false, ...extra });

beforeEach(() => {
  (h.db.apiToken.rows as unknown[]).length = 0;
  h.ads = [row("a1", "CR00147_H07_HER_LP1"), row("a9", "an ad no script ever touched", { creativeCode: null })];
  h.insights = [mday("a1", "2026-12-06", "10.00", 2), mday("a1", "2026-12-07", "20.50", 5), mday("a9", "2026-12-07", "3.00", 0), mday("a1", "2026-12-20", "99", 9)];
  h.orders = [
    // customer columns on purpose: they must never reach the answer
    morder("a1", "2026-12-06T10:00:00Z", "delivered", { collected: "30.00", customerName: "سارة الخطيب", phone: "0791234567", address: "شارع الجامعة", capiRef: "enc:secret" }),
    morder("a1", "2026-12-07T10:00:00Z", "confirmed"),
    morder("a1", "2026-12-07T11:00:00Z", "delivered", { isFake: true }),
    morder("a9", "2026-12-07T09:00:00Z", "new", { matureAt: new Date("2027-01-01T00:00:00Z") }),
    // the edges of the Amman day: 21:30Z on the 5th is 00:30 of the 6th (inside, the first day); 22:00Z on the 8th is the 9th at 01:00 (outside)
    morder("a1", "2026-12-05T21:30:00Z", "confirmed"),
    morder("a1", "2026-12-08T22:00:00Z", "confirmed"),
    morder("a1", "2026-12-05T20:30:00Z", "confirmed"), // 23:30 of the 5th: before the window
  ];
  h.econ = [econ];
  h.settings = { "campaign.rules": { realCostFactor: 1.2, targetCost: 3, breakeven: { TRF01: 4.5 } } };
});

describe("GET /api/v1/vp/creative-performance", () => {
  it("answers a token with vp:read: every ad (also the one no studio script is tied to), only the asked days, the products and the settings", async () => {
    const t = await mint(["vp:read"]);
    const res = await call(t);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({ system: "mediabuyer", version: "v1", since: "2026-12-06", until: "2026-12-08" });
    expect(body.rows.map((r: any) => `${r.ad_id}@${r.date}`)).toEqual(["a1@2026-12-06", "a1@2026-12-07", "a9@2026-12-07"]);
    // the order at 21:30Z on the 5th lands on the 6th (Amman 00:30) with the delivered one; the ones outside the window land nowhere
    expect(body.rows[0]).toMatchObject({ orders: 2, confirmed: 2 }); // 12-20 is outside; the fake order never counts
    expect(body.rows[0]).toMatchObject({ ad_name: "CR00147_H07_HER_LP1", country: "SY", product_code: "TRF01", results: 2, orders: 2, delivered: 1, collected: 1, spend_usd: 10.1 });
    expect(body.rows.find((r: any) => r.ad_id === "a9")).toMatchObject({ creative_code: null, orders: 1, confirmed: 0, mature_orders: 0 });
    expect(body.products.find((p: any) => p.product_code === "TRF01")).toMatchObject({ break_even_usd: 4.5 });
    expect(body.judge).toMatchObject({ real_cost_factor: 1.2, target_cost_usd: 3 });
  });
  it("carries no customer data and no token: not a name, a phone, an address or the encrypted reference", async () => {
    const t = await mint(["vp:read"]);
    const text = JSON.stringify(await (await call(t)).json());
    for (const secret of ["سارة", "الخطيب", "0791234567", "شارع الجامعة", "enc:secret", "capiRef", "customerName", t, hashToken(t)]) expect(text, secret).not.toContain(secret);
  });
  it("refuses without a token, with a token of another scope, and with a revoked one", async () => {
    expect((await call(null)).status).toBe(401);
    expect((await call(await mint(["vp:launch"]))).status).toBe(403);
    expect((await call(await mint(["command.read"]))).status).toBe(403);
    const t = await mint(["vp:read"]);
    await h.db.apiToken.updateMany({ where: {}, data: { revokedAt: new Date() } });
    expect((await call(t)).status).toBe(401);
  });
  it("refuses a window that is not YYYY-MM-DD, runs backwards, or is longer than 31 days", async () => {
    const t = await mint(["vp:read"]);
    for (const qs of ["", "since=1/12/2026", "since=2026-12-08&until=2026-12-01", "since=2026-11-01&until=2026-12-05", "until=2026-12-05", "since=2026-02-31&until=2026-03-05", "since=2026-12-01&until=2026-12-32"]) {
      const res = await call(t, qs);
      expect(res.status, qs).toBe(400);
      expect((await res.json()).code).toBe("invalid_range");
    }
    expect((await call(t, "since=2026-11-05&until=2026-12-05")).status).toBe(200); // 31 days exactly
  });
  it("answers 429 with Retry-After after thirty calls a minute for one token", async () => {
    const t = await mint(["vp:read"]);
    let last: Response | null = null;
    for (let i = 0; i < 31; i++) last = await call(t);
    expect(last!.status).toBe(429);
    expect(Number(last!.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await last!.json()).code).toBe("rate_limited");
  });
  it("skips an ad whose id is not shaped like an id, and names an odd currency «unknown» — the net under the route never becomes the switch of the whole door", () => {
    const r = build({ ads: [{ ...ADS[0]!, id: "a1 0791234567" }, ADS[1]!], insights: [ins("a1 0791234567", "2026-12-06", 1, 1), ins("a2", "2026-12-07", 0, 0, { fxMissing: "ج ن ه", spend: 0 })], orders: [] });
    expect(r.rows.map((x) => x.ad_id)).toEqual(["a2"]);
    expect(r.rows[0]!.rate_missing).toBe("unknown");
  });
  it("does not send an answer that carries a forbidden key or a phone, whatever put it there", async () => {
    const t = await mint(["vp:read"]);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const mod = await import("@/server/creative-performance");
    const out = { rows: [], products: [], judge: {} };
    const spy = vi.spyOn(mod, "loadCreativePerformance");
    spy.mockResolvedValueOnce({ ...out, rows: [{ customer: "x" }] } as never);
    const a = await call(t);
    expect(a.status).toBe(500);
    expect(JSON.stringify(await a.json())).not.toContain("customer");
    spy.mockResolvedValueOnce({ ...out, rows: [{ ad_id: "0791234567" }] } as never);
    expect((await call(t)).status).toBe(500);
    vi.restoreAllMocks();
    expect((await call(t)).status).toBe(200);
  });
  it("a code with a phone in it never reaches the answer: a creative, product or country code is kept only when it looks like a code", async () => {
    const t = await mint(["vp:read"]);
    h.ads = [row("a1", "x", { creativeCode: "0791234567", adSet: { metaId: "s1", campaign: { metaId: "c1", productCode: "a@b.com", parsedMarket: "SY", account: { market: "SY" } } } })];
    const res = await call(t);
    expect(res.status).toBe(200);
    expect((await res.json()).rows[0]).toMatchObject({ creative_code: null, product_code: null });
  });
});
