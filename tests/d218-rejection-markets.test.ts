/**
 * D218 · WHY ORDERS WERE REFUSED, AND WHICH COUNTRY EACH THING BELONGS TO. (أ) the OMS's refusal codes are kept (codes only), split in four sources by a table the owner can change, shown on the home under the confirmation rate, per ad, and read by
 * the night round. (ب) a country or a store added in the settings gets its spend and its orders by itself, and what nothing places is a line «غير مربوط», never dropped. The database is a double; the arithmetic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({
  rates: {} as Record<string, unknown>,
  conflicts: [] as unknown[],
  saved: [] as { key: string; value: unknown }[],
  econ: [] as Row[],
  accounts: [] as Row[],
  campaigns: [] as Row[],
  ads: [] as Row[],
  insights: [] as Row[],
  orders: [] as Row[],
  truth: [] as Row[],
  truthDeletes: [] as Row[],
  alerts: [] as Row[],
  pdays: [] as Row[],
  audits: [] as Row[],
  aliases: [] as Row[],
  rules: {} as Record<string, string>,
  countries: [] as Row[],
  stores: [] as Row[],
}));

const flatten = () => s.insights.map((i) => ({ ...i, _sum: { spend: i.spend, impressions: i.impressions ?? 0, linkClicks: 0, purchases: 0 } }));
const distinct = (rows: Row[], by: string[]) => [...new Map(rows.map((r) => [by.map((k) => r[k]).join("|"), Object.fromEntries(by.map((k) => [k, r[k]]))])).values()].map((r) => ({ ...r, _count: { _all: 1 } }));

vi.mock("@/server/db", () => ({
  db: {
    productEconomics: {
      findMany: async () => s.econ,
      findUnique: async ({ where }: { where: Row }) => s.econ.find((e) => e.productCode === where.productCode) ?? null,
      upsert: async ({ where, create, update }: Row) => {
        const e = s.econ.find((x) => x.productCode === where.productCode);
        if (e) Object.assign(e, update);
        else s.econ.push({ ...create });
      },
      updateMany: async ({ where, data }: Row) => s.econ.filter((e) => e.productCode === where.productCode).forEach((e) => Object.assign(e, data)),
    },
    productAlias: { findMany: async () => s.aliases, upsert: async () => ({}) },
    country: { findMany: async () => s.countries },
    store: { findMany: async () => s.stores },
    page: { findMany: async () => [] },
    adAccount: { findMany: async () => s.accounts },
    campaign: { findMany: async () => s.campaigns },
    adSet: { findMany: async () => [] },
    ad: { findMany: async () => s.ads },
    insightDaily: {
      findMany: async ({ where }: Row) => s.insights.filter((i) => !(where.date instanceof Date) || i.date.getTime() === where.date.getTime()),
      groupBy: async () => flatten(),
    },
    attributedOrder: {
      findMany: async ({ where }: Row) => s.orders.filter((o) => !where?.createdAtOms || (o.createdAtOms >= where.createdAtOms.gte && o.createdAtOms < where.createdAtOms.lt)),
      deleteMany: async () => ({ count: 0 }),
      upsert: async ({ create }: Row) => void s.orders.push(create),
      groupBy: async ({ by }: { by: string[] }) => distinct(s.orders, by),
    },
    truthDaily: { upsert: async ({ create }: Row) => void s.truth.push(create), deleteMany: async (q: Row) => void s.truthDeletes.push(q), findMany: async () => s.truth.filter((t) => t.spendMissing || t.moneyMissing) },
    alert: { create: async ({ data }: Row) => void s.alerts.push(data) },
    auditLog: { findFirst: async ({ where }: Row) => s.audits.find((a) => a.targetId === where.targetId) ?? null },
    productDay: { findMany: async () => s.pdays },
    stockSnapshot: { findMany: async () => [] },
  },
}));
vi.mock("@/server/settings", () => ({
  getSetting: async (key: string) =>
    key === "currency.rates" ? s.rates : key === "oms.product_conflicts" ? s.conflicts : key === "economics.fx_fee" ? 0 : key === "economics.overhead_factor" ? 1 : key === "rejection.rules" ? s.rules : key === "truth.confirm_window_h" ? 24 : { targetCost: null, breakeven: {} },
  setSetting: async (key: string, value: unknown) => (s.saved.push({ key, value }), 1),
}));
vi.mock("@/server/redact", () => ({ forViewer: async <T>(v: T) => v }));

import { loadNumbers } from "@/lib/numbers-view";
import { homeTiles } from "@/core/compare";
import { indexFacts, metricsOf, COLUMNS, type OrderRow } from "@/core/ads-table";
import { OmsOrder, reasonFields, toAttributedOrder } from "@/adapters/oms";
import { DEFAULT_REJECTION_RULES, REJECTION_SOURCES, cleanReasonCode, refusalLine, refusalOf, rulesFrom, sourceOf } from "@/core/rejection";
import { codesInName, linksFrom, placeCampaign, placeOrder, unlinkedLine, type CampaignFacts, type LinkBook } from "@/core/market-link";
import { SET_KEYS, STATS, type NumbersSet } from "@/core/numbers";
import type { SourceFacts } from "@/core/numbers-readiness";

type Row2 = Record<string, any>;
const D = (day: string) => new Date(`${day}T00:00:00Z`);
const DAY = "2026-11-20";
const NOW = new Date("2026-11-22T09:00:00Z");
const econ = (code: string, market = "SY") => ({ productCode: code, name: code, market, price: "20", unitCost: "2", deliveryFee: "1", returnFee: "0", codFeePct: "0", confirmCost: "0.3", stockDays: null, source: "actual" });
const order = (id: string, status: string, over: Row2 = {}) => ({ omsOrderId: id, productCode: "TIN01", market: "SY", currency: "USD", status, orderValue: "20", collected: null, adId: "AD1", createdAtOms: new Date(`${DAY}T10:00:00Z`), matureAt: D("2026-11-21"), isFake: false, method: "ad_id", confirmedAt: null, shippedAt: null, rejectionReason: null, returnReason: null, ...over });
const FACTS: SourceFacts = { now: NOW.toISOString(), metaLinked: true, spendYesterday: true, omsLinked: true, omsLastPullAt: "2026-11-22T08:30:00.000Z", productsWithoutBreakeven: 0, unmappedFolders: 0, productsWithoutName: 0, stockFresh: true };
const set = (over: Partial<NumbersSet> = {}): NumbersSet => ({ ...Object.fromEntries(SET_KEYS.map((k) => [k, null])), ...over }) as NumbersSet;

beforeEach(() => {
  Object.assign(s, { rates: {}, conflicts: [], saved: [], econ: [econ("TIN01")], accounts: [], campaigns: [], ads: [], insights: [], orders: [], truth: [], truthDeletes: [], alerts: [], pdays: [], audits: [], aliases: [{ productCode: "TIN01", alias: "طنين" }], rules: {}, countries: [], stores: [] });
});

// ───────────────────────────── (أ) why an order was refused ─────────────────────────────

describe("the codes and the four sources", () => {
  it("the starting table puts each of the OMS's eleven reasons where the owner said, and the after-shipping ones with the shipping", () => {
    const by = (src: string) => Object.entries(DEFAULT_REJECTION_RULES).filter(([, v]) => v === src).map(([k]) => k).sort();
    expect(by("ad")).toEqual(["DUPLICATE_ORDER", "FAKE_ORDER", "WRONG_NUMBER"]);
    expect(by("offer")).toEqual(["CUSTOMER_CHANGED_MIND", "CUSTOMER_DOES_NOT_WANT_PRODUCT", "FOUND_CHEAPER_ELSEWHERE", "MODERATOR_DATA_ERROR", "NO_ANSWER", "NO_ANSWER_3_ATTEMPTS", "NO_ANSWER_5_ATTEMPTS", "PRICE_TOO_HIGH", "WINBACK_NO_ANSWER"]);
    expect(by("shipping")).toEqual(["FAILED_DELIVERY", "OUT_OF_SERVICE_AREA", "OUT_OF_STOCK", "RETURNED"]);
    expect(by("unspecified")).toContain("OTHER");
    expect(REJECTION_SOURCES).toEqual(["ad", "offer", "shipping", "unspecified"]);
  });

  it("a code is only kept when it is shaped like one: free text, a sentence, a phone — never", () => {
    expect(cleanReasonCode("fake_order")).toBe("FAKE_ORDER");
    expect(cleanReasonCode(" NO_ANSWER ")).toBe("NO_ANSWER");
    for (const bad of ["الزبون قال رقمي 0791234567", "0791234567", "he said call me back later please", "", null, 7, "A"]) expect(cleanReasonCode(bad as never), String(bad)).toBeNull();
  });

  it("the owner's table is laid over the starting one; a wrong code or a wrong source in it is ignored, a code it does not know is «غير محدد»", () => {
    const rules = rulesFrom({ PRICE_TOO_HIGH: "ad", "not a code": "shipping", NO_ANSWER: "nowhere" });
    expect(rules.PRICE_TOO_HIGH).toBe("ad");
    expect(rules.NO_ANSWER).toBe("offer");
    expect(sourceOf("SOME_NEW_REASON", rules)).toBe("unspecified");
    expect(sourceOf(null, rules)).toBe("unspecified");
    expect(rulesFrom(null)).toEqual(DEFAULT_REJECTION_RULES);
  });

  it("an order is refused when it was canceled or came back; a canceled one with no code is «غير محدد», a returned one with no code is the shipping's", () => {
    const rules = rulesFrom(null);
    expect(refusalOf({ status: "canceled", rejectionReason: "WRONG_NUMBER" }, rules)).toEqual({ code: "WRONG_NUMBER", source: "ad" });
    expect(refusalOf({ status: "canceled" }, rules)).toEqual({ code: "UNKNOWN", source: "unspecified" });
    expect(refusalOf({ status: "returned", returnReason: "FAILED_DELIVERY" }, rules)).toEqual({ code: "FAILED_DELIVERY", source: "shipping" });
    expect(refusalOf({ status: "returned" }, rules)).toEqual({ code: "RETURNED", source: "shipping" });
    for (const status of ["new", "confirmed", "shipped", "delivered"]) expect(refusalOf({ status, rejectionReason: "NO_ANSWER" }, rules), status).toBeNull();
  });

  it("the line under the rate says only the sources that have orders", () => {
    expect(refusalLine({ ad: 3, offer: 0, shipping: 2, unspecified: null })).toBe("سبب الرفض: الإعلان 3 · الشحن 2");
    expect(refusalLine({ ad: 0, offer: 0 })).toBeNull();
    expect(refusalLine({})).toBeNull();
  });
});

describe("what the pull keeps of an order", () => {
  const base = { order_id: "o1", product_code: "TIN01", country: "JO", channel: "website", status: "canceled", created_at: "2026-11-20T10:00:00+03:00", order_value: "20", currency: "USD" };

  it("the codes and the store id of the OMS, in either spelling; the free-text note is not read at all", () => {
    const parsed = OmsOrder.parse({ ...base, rejectionReason: "no_answer", rejection_note: "اتصل على 0791234567", return_reason: "FAILED_DELIVERY", storeId: 12 });
    const row = toAttributedOrder(parsed, 24);
    expect(row).toMatchObject({ rejectionReason: "NO_ANSWER", returnReason: "FAILED_DELIVERY", storeId: "12" });
    expect(JSON.stringify(row)).not.toContain("0791234567");
    expect(Object.keys(row)).not.toContain("rejection_note");
  });

  it("a reason that is not a code, or a store id that is not an id, is dropped — the order itself is kept", () => {
    expect(reasonFields({ rejection_reason: "رقم الزبون غلط 0791234567", store_id: "a b c!" })).toEqual({ rejectionReason: null, returnReason: null, storeId: null });
    expect(toAttributedOrder(OmsOrder.parse(base), 24)).toMatchObject({ rejectionReason: null, returnReason: null, storeId: null, status: "canceled" });
  });
});

describe("the numbers: the refused orders by source", () => {
  const camp = { metaId: "C1", name: "n", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
  const refused = () => [
    order("1", "canceled", { rejectionReason: "FAKE_ORDER" }),
    order("2", "canceled", { rejectionReason: "WRONG_NUMBER" }),
    order("3", "canceled", { rejectionReason: "NO_ANSWER", confirmedAt: new Date(`${DAY}T11:00:00Z`) }),
    order("4", "canceled", { rejectionReason: "PRICE_TOO_HIGH" }),
    order("5", "returned", { returnReason: "FAILED_DELIVERY", confirmedAt: new Date(`${DAY}T11:00:00Z`) }),
    order("6", "canceled", { rejectionReason: "OTHER" }),
    order("7", "canceled"),
    order("8", "confirmed", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }),
  ];
  const cur = async () => (await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW)).products.find((p) => p.code === "TIN01")!.current;

  it("splits the canceled and the returned orders of the day by who the reason points at; the confirmed one is not in it", async () => {
    s.campaigns = [camp];
    s.orders = refused();
    const c = await cur();
    expect([c.refusedAd, c.refusedOffer, c.refusedShipping, c.refusedOther]).toEqual([2, 2, 1, 2]);
    expect(c.ordersIn).toBe(8);
  });

  it("follows the owner's table: move «السعر غالي» to the ad and the numbers move with it, with no change of code", async () => {
    s.campaigns = [camp];
    s.orders = refused();
    s.rules = { PRICE_TOO_HIGH: "ad" };
    const c = await cur();
    expect([c.refusedAd, c.refusedOffer]).toEqual([3, 1]);
  });

  it("the reasons say «أكتر أسباب الرفض» in words, from the OMS's codes", async () => {
    s.campaigns = [camp];
    s.orders = refused();
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    const reasons = n.products.find((p) => p.code === "TIN01")!.rejectReasons;
    expect(reasons.map((r) => r.reason)).toContain("طلب وهمي");
    expect(reasons.find((r) => r.reason === "رقم غلط")?.count).toBe(1);
  });

  it("a day with no OMS orders is not known — never a zero", async () => {
    s.campaigns = [camp];
    s.insights = [{ level: "campaign", objectId: "C1", date: D(DAY), spend: 10, currency: "USD", source: "api", impressions: 100 }];
    const c = await cur();
    expect([c.refusedAd, c.refusedOffer, c.refusedShipping, c.refusedOther]).toEqual([null, null, null, null]);
  });

  it("every number has its rule in the glossary", () => {
    for (const k of ["refusedAd", "refusedOffer", "refusedShipping", "refusedOther"]) expect(STATS.find((x) => x.key === k), k).toBeTruthy();
  });
});

describe("the home: a small line under the confirmation rate", () => {
  it("says why the refused ones were refused, only on the confirmation tile and only when it has a number", () => {
    const cur = set({ confirmRate: 60, refusedAd: 3, refusedOffer: 5, refusedShipping: 0, refusedOther: 1 });
    const tiles = homeTiles(cur, cur, FACTS, { days: 7, toDay: "2026-11-21" });
    expect(tiles.find((t) => t.key === "confirmRate")!.note).toBe("سبب الرفض: الإعلان 3 · العرض والتأكيد 5 · غير محدد 1");
    expect(tiles.filter((t) => t.note).map((t) => t.key)).toEqual(["confirmRate"]);
    const none = homeTiles(set({ confirmRate: null }), set(), FACTS, { days: 7, toDay: "2026-11-21" });
    expect(none.find((t) => t.key === "confirmRate")!.note ?? null).toBeNull();
  });
});

describe("per ad, and for the night round", () => {
  it("each ad's refused orders by source are columns of the ads table (off until the owner adds them)", () => {
    for (const k of ["refusedAd", "refusedOffer", "refusedShipping", "refusedOther"]) expect(COLUMNS.find((c) => c.key === k), k).toMatchObject({ on: false, term: k });
    const orders: OrderRow[] = [
      { adId: "A1", adSetId: "S1", campaignId: "C1", day: DAY, status: "canceled", matureAt: 0, messaging: false, refusal: "ad" },
      { adId: "A1", adSetId: "S1", campaignId: "C1", day: DAY, status: "canceled", matureAt: 0, messaging: false, refusal: "offer" },
      { adId: "A1", adSetId: "S1", campaignId: "C1", day: DAY, status: "confirmed", matureAt: 0, messaging: false, refusal: null },
      { adId: "A2", adSetId: "S1", campaignId: "C1", day: DAY, status: "returned", matureAt: 0, messaging: false, refusal: "shipping" },
    ];
    const roots = [{ id: "C1", level: "campaign" as const, children: [{ id: "S1", level: "adset" as const, children: [{ id: "A1", level: "ad" as const, children: [] }, { id: "A2", level: "ad" as const, children: [] }] }] }];
    const facts = indexFacts(roots, [], orders, Date.parse(`${DAY}T20:00:00Z`));
    const w = { from: DAY, to: DAY };
    const view = { spend: null, ctr: null, hook: null, hold: null, cpaPixel: null, confirmRate: null, costPerConfirmed: null, profit: null, gap: null };
    const a1 = metricsOf(facts.counted("ad", "A1", w), view, null);
    expect([a1.refusedAd, a1.refusedOffer, a1.refusedShipping, a1.refusedOther]).toEqual([1, 1, 0, 0]);
    const a2 = metricsOf(facts.counted("ad", "A2", w), view, null);
    expect([a2.refusedAd, a2.refusedShipping]).toEqual([0, 1]);
    // an ad with no orders has nothing to say: «—»
    expect(metricsOf(facts.counted("ad", "A9", w), view, null).refusedAd).toBeNull();
  });

  it("the night round reads the owner's table and the last seven days through get_rules", () => {
    const tools = readFileSync("src/server/mcp/tools.ts", "utf8");
    expect(tools).toContain("loadRejectionView");
    expect(tools).toMatch(/country_unset, rejection \}/);
    const read = readFileSync("src/server/rejection-read.ts", "utf8");
    expect(read).toContain("rulesFrom");
    expect(read).not.toMatch(/capiRef|phone/i);
  });
});

describe("the table is a setting the owner changes, not a constant", () => {
  it("both settings are saved from the site, as the owner only, with their own check", () => {
    const route = readFileSync("src/app/api/settings/[key]/route.ts", "utf8");
    expect(route).toContain('"rejection.rules"');
    expect(route).toContain('"country.links"');
    const settings = readFileSync("src/server/settings.ts", "utf8");
    expect(settings).toContain('"rejection.rules": DEFAULT_REJECTION_RULES');
    expect(settings).toContain('"country.links"');
    expect(readFileSync("src/app/(app)/rules/page.tsx", "utf8")).toContain("RejectionRulesEditor");
  });
});

// ───────────────────────────── (ب) a country and a store of their own ─────────────────────────────

const BOOK: LinkBook = {
  countries: ["SY", "JO", "AE"],
  pages: [{ code: "AM", storeKey: "mubarak-jo" }, { code: "XX", storeKey: null }],
  stores: [{ key: "mubarak-jo", countryKey: "JO", omsStoreId: "77" }, { key: "gulf", countryKey: "AE", omsStoreId: "90" }],
};
const camp = (over: Partial<CampaignFacts> = {}): CampaignFacts => ({ name: "AlMubarak_SALES_JO_C01", fromName: null, confirmed: null, accountMetaId: "act_1", accountMarket: null, adsets: [], ...over });

describe("a campaign is placed by the first thing that says a country", () => {
  it("the name that follows the naming, then what the owner confirmed, then the prefix, the account, a code in the name, the page's store, the countries it targets, the account's own market", () => {
    expect(placeCampaign(camp({ fromName: "SY", confirmed: "JO" }), linksFrom(null), BOOK)).toEqual({ market: "SY", via: "name" });
    expect(placeCampaign(camp({ confirmed: "AE" }), linksFrom(null), BOOK)).toEqual({ market: "AE", via: "confirmed" });
    const links = linksFrom({ prefixes: { almubarak: "AE" }, accounts: { act_1: "SY" } });
    expect(placeCampaign(camp(), links, BOOK)).toEqual({ market: "AE", via: "prefix" });
    expect(placeCampaign(camp(), linksFrom({ accounts: { act_1: "SY" } }), BOOK)).toEqual({ market: "SY", via: "account" });
    expect(placeCampaign(camp(), linksFrom(null), BOOK)).toEqual({ market: "JO", via: "token" });
    expect(placeCampaign(camp({ name: "حملة 5", adsets: [{ pageCode: "AM", countries: [] }] }), linksFrom(null), BOOK)).toEqual({ market: "JO", via: "page" });
    expect(placeCampaign(camp({ name: "حملة 5", adsets: [{ pageCode: null, countries: ["AE"] }, { pageCode: null, countries: ["AE"] }] }), linksFrom(null), BOOK)).toEqual({ market: "AE", via: "geo" });
    expect(placeCampaign(camp({ name: "حملة 5", accountMarket: "SY" }), linksFrom(null), BOOK)).toEqual({ market: "SY", via: "account_market" });
    expect(placeCampaign(camp({ name: "حملة 5" }), linksFrom(null), BOOK)).toEqual({ market: null, via: null });
  });

  it("never guesses: two countries in a name, mixed targeting, or a page with no store place nothing", () => {
    expect(codesInName("X_JO_SY_C1", new Set(["SY", "JO"]))).toEqual(["JO", "SY"]);
    expect(placeCampaign(camp({ name: "X_JO_SY_C1" }), linksFrom(null), BOOK).market).toBeNull();
    expect(placeCampaign(camp({ name: "z", adsets: [{ pageCode: null, countries: ["AE"] }, { pageCode: null, countries: ["JO"] }] }), linksFrom(null), BOOK).market).toBeNull();
    expect(placeCampaign(camp({ name: "z", adsets: [{ pageCode: "XX", countries: [] }] }), linksFrom(null), BOOK).market).toBeNull();
    // a 2-letter word that is not a country the site holds is not a country
    expect(codesInName("Promo_UK_Spring", new Set(["SY", "JO"]))).toEqual([]);
  });

  it("the longest prefix wins, and a link with a wrong code or key is dropped", () => {
    const links = linksFrom({ prefixes: { Al: "SY", AlMubarak: "JO", x: "JO", Bad: "jordan" }, accounts: { act_5: "AE", nope: "AE", act_6: "xx" } });
    expect(links).toEqual({ prefixes: { Al: "SY", AlMubarak: "JO" }, accounts: { act_5: "AE" } });
    expect(placeCampaign(camp({ name: "AlMubarak_SALES" }), links, BOOK).market).toBe("JO");
  });
});

describe("an order is placed by its country, else by its store", () => {
  it("the country the OMS says when the site holds it; else the store's; else as it came", () => {
    expect(placeOrder({ country: "JO", storeId: "90" }, BOOK)).toBe("JO");
    expect(placeOrder({ country: "", storeId: "90" }, BOOK)).toBe("AE");
    expect(placeOrder({ country: "Jordan", storeId: "77" }, BOOK)).toBe("JO");
    expect(placeOrder({ country: "ZZ", storeId: "5" }, BOOK)).toBe("ZZ");
    expect(placeOrder({ country: undefined, storeId: null }, BOOK)).toBe("");
  });

  it("the pull places the order through the book before it is stored", () => {
    const pull = readFileSync("src/jobs/truth.ts", "utf8");
    expect(pull).toContain("placeOrder({ country: row.market, storeId: row.storeId }, book)");
  });
});

describe("what nothing places is said, not dropped", () => {
  it("«غير مربوط: X$ / N طلب»", () => {
    expect(unlinkedLine({ spend: 123.456, orders: 4 })).toBe("غير مربوط: 123.46$ / 4 طلب");
    expect(unlinkedLine({ spend: 0, orders: 3 })).toBe("غير مربوط: 3 طلب");
    expect(unlinkedLine({ spend: 10, orders: 0 })).toBe("غير مربوط: 10$");
    expect(unlinkedLine({ spend: 0, orders: 0 })).toBeNull();
    expect(unlinkedLine(undefined)).toBeNull();
  });

  it("the numbers add the spend and the orders of the lines whose country the site does not hold", async () => {
    // JO's campaign is placed nowhere: its spend sits on a line with no country
    // one product in two markets: its campaign is placed nowhere (so its spend is on the line with no country), and its orders of «ZZ» are of a country the site does not hold
    s.campaigns = [{ metaId: "C1", name: "AlMubarak_X", productCode: "TIN01", parsedMarket: null, account: { market: null, currency: "USD" } }];
    s.insights = [{ level: "campaign", objectId: "C1", date: D(DAY), spend: 50, currency: "USD", source: "api", impressions: 100 }];
    s.orders = [order("a", "new", { productCode: "TIN01" }), order("b", "new", { productCode: "TIN01", market: "ZZ" }), order("c", "new", { productCode: "TIN01", market: "ZZ" })];
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.unlinked!.spend).toBeGreaterThanOrEqual(50);
    expect(n.unlinked!.orders).toBe(2);
  });

  it("the home draws the line, and the worker keeps it with the tiles", () => {
    expect(readFileSync("src/components/home/home-sections.tsx", "utf8")).toContain("unlinkedLine(c.unlinked)");
    expect(readFileSync("src/server/dash-snapshot.ts", "utf8")).toContain('"unlinked"');
  });
});

describe("the sync never wipes what the linker found, and a link places the campaigns at once", () => {
  it("the structure sync writes a market only when the name or the owner's confirmation says one, and relinks after it", () => {
    const sync = readFileSync("src/jobs/meta-sync.ts", "utf8");
    expect(sync).toContain('marketVia: "name"');
    expect(sync).toContain('marketVia: "confirmed"');
    expect(sync).toContain("relinkCampaigns()");
    expect(sync).toContain("targetedCountries(s.targeting)");
  });

  it("a change in the places or in the links relinks", () => {
    expect(readFileSync("src/server/places.ts", "utf8").match(/replace\(\);/g)!.length).toBeGreaterThanOrEqual(5);
    expect(readFileSync("src/app/api/settings/[key]/route.ts", "utf8")).toContain('key === "country.links"');
  });
});
