/**
 * D225 · the market of a product comes from the OMS. The catalogue used to be written «SY», so KAMAA-JO (a Jordan store's product) sat on Syria next to the real Syria
 * one, the two said the same thing there, and no Kamaa campaign could be linked. The OMS sends the currency of the prices (not the store's id), and the site's book of
 * countries says which country uses it. The same case runs end to end: two products with the same name, one with a Jordanian store, and the campaigns that wait.
 * No product code is written in the code: the codes below are the test's own data.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { marketFromOms, type MarketBook } from "@/core/product-market";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, any> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const clock = () => new Date();
  h.db = Object.assign(base, {
    adSet: makeTable(() => ({}), [["metaId"]], clock),
    ad: makeTable(() => ({}), [["metaId"]], clock),
    productAlias: makeTable(() => ({}), [["productCode", "alias"]], clock),
    productEconomics: makeTable(() => ({}), [["productCode"]], clock),
    country: makeTable(() => ({}), [["key"]], clock),
    store: makeTable(() => ({}), [["key"]], clock),
    page: makeTable(() => ({}), [["metaId"]], clock),
    attributedOrder: makeTable(() => ({}), [["omsOrderId"]], clock),
    courier: makeTable(() => ({}), [["code"]], clock),
    alert: makeTable(() => ({}), [], clock),
    auditLog: makeTable(() => ({}), [], clock),
    truthDaily: makeTable(() => ({}), [], clock),
    productDay: makeTable(() => ({}), [], clock),
    insightDaily: makeTable(() => ({}), [], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "truth.confirm_window_h" ? 24 : []), setSetting: async () => 1 }));
vi.mock("@/server/money", async () => ({ loadRates: async () => (await import("@/core/currency")).rateTable({}), loadProductMarkets: async () => ({ marketsOf: () => [] }), objectCurrencies: async () => ({}), spendConverter: async () => () => null }));

import { syncOms } from "@/jobs/truth";

const book: MarketBook = {
  countries: [
    { key: "SY", currency: "SYP", active: true },
    { key: "JO", currency: "JOD", active: true },
    { key: "EG", currency: "EGP", active: false },
  ],
  stores: [{ countryKey: "JO", omsStoreId: "store-jo" }],
};

describe("marketFromOms — the OMS's own words, read through the book", () => {
  it("the currency of the prices places the product when one country on the book uses it", () => {
    expect(marketFromOms({ currency: "JOD" }, book)).toEqual({ market: "JO", via: "currency" });
    expect(marketFromOms({ currency: "syp" }, book)).toEqual({ market: "SY", via: "currency" });
  });
  it("dollars, a currency nobody uses, a country switched off and a currency two countries share place nothing", () => {
    expect(marketFromOms({ currency: "USD" }, book)).toBeNull();
    expect(marketFromOms({ currency: "XYZ" }, book)).toBeNull();
    expect(marketFromOms({ currency: "EGP" }, book)).toBeNull();
    expect(marketFromOms({}, book)).toBeNull();
    const shared: MarketBook = { ...book, countries: [...book.countries, { key: "XX", currency: "JOD", active: true }] };
    expect(marketFromOms({ currency: "JOD" }, shared)).toBeNull();
  });
  it("a store id the book holds wins over the currency; an unknown one falls back to the currency", () => {
    expect(marketFromOms({ storeId: "store-jo", currency: "SYP" }, book)).toEqual({ market: "JO", via: "store" });
    expect(marketFromOms({ storeId: "nobody", currency: "JOD" }, book)).toEqual({ market: "JO", via: "currency" });
  });
});

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const KAMAA = "ماء الكمأة";
// the catalogue as the OMS sends it: a name, a code, the currency of the prices — no store id
const CATALOGUE = [
  { code: "P-SYR", name: KAMAA, currency: "SYP", price_options: [{ price: "100000" }] },
  { code: "P-JOR", name: KAMAA, currency: "JOD", price_options: [{ price: "9.00" }] },
  { code: "P-KAMAA-20", name: "عبوة 20 مل", currency: "SYP", price_options: [{ price: "50000" }] },
];
const oms = (items: unknown[]) => ({
  baseUrl: "https://oms.example",
  token: "k",
  sleep: async () => {},
  fetch: (async (input: string) => (new URL(input).pathname.endsWith("/products") ? json({ items }) : json({ items: [], next_cursor: null }))) as unknown as typeof fetch,
});

const seed = async () => {
  // production's state: every product born on the old default, and the Kamaa campaigns waiting
  for (const p of CATALOGUE) h.db.productEconomics.rows.push({ id: p.code, productCode: p.code, name: p.name, market: "SY", price: "0", unitCost: "0", deliveryFee: "0", returnFee: "0", codFeePct: "0", confirmCost: 0.3, stockDays: null, source: "estimate", moneyMissing: null });
  const acc = await h.db.adAccount.create({ data: { metaId: "act_1", name: "حساب", currency: "USD", timezone: "Asia/Amman", status: "ACTIVE" } });
  const mk = (id: string, name: string) => h.db.campaign.create({ data: { metaId: id, accountId: acc.id, name, status: "ACTIVE", productCode: null } });
  await mk("c1", "AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C01");
  await mk("c2", "AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C02");
  await mk("c3", "AsrarJamal_KamaaEye_JO_MSG_SALES_CBO_011226_C01");
};
const linked = (metaId: string) => h.db.campaign.rows.find((c: any) => c.metaId === metaId)?.productCode ?? null;
const marketOf = (code: string) => h.db.productEconomics.rows.find((e: any) => e.productCode === code)?.market;

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

describe("a pull puts each product in the market the OMS says, and the Kamaa campaigns link by themselves", () => {
  it("two products with the same name, one on a Jordanian store: Syria → the Syrian one, Jordan → the Jordanian one; the weak-by-name code changes nothing", async () => {
    await seed();
    await syncOms(oms(CATALOGUE), new Date("2026-12-01T00:00:00Z"));
    expect(marketOf("P-JOR")).toBe("JO");
    expect(marketOf("P-SYR")).toBe("SY");
    expect(marketOf("P-KAMAA-20")).toBe("SY");
    expect(linked("c1")).toBe("P-SYR");
    expect(linked("c2")).toBe("P-SYR");
    expect(linked("c3")).toBe("P-JOR");
    expect(h.db.campaign.rows.filter((c: any) => !c.productCode)).toHaveLength(0);
  });
  it("a market the owner typed (he saved the product: it has an audit row) is never moved", async () => {
    await seed();
    h.db.auditLog.rows.push({ id: "a1", action: "product.update", targetType: "product", targetId: "P-JOR" });
    await syncOms(oms(CATALOGUE), new Date("2026-12-01T00:00:00Z"));
    expect(marketOf("P-JOR")).toBe("SY");
    expect(linked("c3")).toBeNull();
  });
  it("a product the OMS gives dollars for keeps the market it has", async () => {
    await seed();
    h.db.productEconomics.rows.find((e: any) => e.productCode === "P-JOR").market = "JO";
    await syncOms(oms(CATALOGUE.map((p) => (p.code === "P-JOR" ? { ...p, currency: "USD" } : p))), new Date("2026-12-01T00:00:00Z"));
    expect(marketOf("P-JOR")).toBe("JO");
  });
  it("a new product is born in the market the OMS says, not on «SY»", async () => {
    await syncOms(oms([CATALOGUE[1]]), new Date("2026-12-01T00:00:00Z"));
    expect(marketOf("P-JOR")).toBe("JO");
  });
});
