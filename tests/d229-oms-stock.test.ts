/**
 * D229 · the OMS's days of cover (`stock_days`, sent with the catalogue) are kept as a stock reading (source «oms»), so the readiness line «المخزون: في قراءة من آخر 24 ساعة» no longer waits for an agent
 * to push one by hand. A product with no figure gets no reading; an unchanged figure is not written again within 12 hours.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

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
    stockSnapshot: makeTable(() => ({}), [], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "truth.confirm_window_h" ? 24 : []), setSetting: async () => 1 }));
vi.mock("@/server/money", async () => ({ loadRates: async () => (await import("@/core/currency")).rateTable({}), loadProductMarkets: async () => ({ marketsOf: () => [] }), objectCurrencies: async () => ({}), spendConverter: async () => () => null }));

import { syncOms } from "@/jobs/truth";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const oms = (items: unknown[]) => ({
  baseUrl: "https://oms.example",
  token: "k",
  sleep: async () => {},
  fetch: (async (input: string) => (new URL(input).pathname.endsWith("/products") ? json({ items }) : json({ items: [], next_cursor: null }))) as unknown as typeof fetch,
});
const P = (code: string, stock_days: number | null | undefined) => ({ code, name: `منتج ${code}`, currency: "USD", price_options: [{ price: "10" }], ...(stock_days === undefined ? {} : { stock_days }) });
const snaps = () => h.db.stockSnapshot.rows.map((r: any) => [r.productCode, Number(r.daysCover), r.source]);

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

describe("the OMS's days of cover become a stock reading", () => {
  it("each product with a figure is kept as a reading (source oms) — a product with none, or a null, gets nothing", async () => {
    await syncOms(oms([P("A", 12.34), P("B", null), P("C", undefined), P("D", 0)]), new Date("2026-12-01T00:00:00Z"));
    expect(snaps().sort()).toEqual([["A", 12.3, "oms"], ["D", 0, "oms"]]);
  });
  it("a second pull with the same figure writes nothing; a figure that moved is a new reading", async () => {
    await syncOms(oms([P("A", 12)]), new Date("2026-12-01T00:00:00Z"));
    await syncOms(oms([P("A", 12)]), new Date("2026-12-01T00:00:00Z"));
    expect(snaps()).toHaveLength(1);
    await syncOms(oms([P("A", 11)]), new Date("2026-12-01T00:00:00Z"));
    expect(snaps()).toEqual([["A", 12, "oms"], ["A", 11, "oms"]]);
  });
  it("the readiness line sees it: a reading from the last 24 hours exists", async () => {
    await syncOms(oms([P("A", 9)]), new Date("2026-12-01T00:00:00Z"));
    const fresh = await h.db.stockSnapshot.findFirst({ where: { at: { gte: new Date(Date.now() - 24 * 3_600_000) } } });
    expect(fresh).not.toBeNull();
  });
});
