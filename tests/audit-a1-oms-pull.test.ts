/**
 * AUDIT FIX A1 (D118). Production: the connection test answered 47 products while every hourly pull failed «OMS /products answered 403» — the pull names the
 * cost fields, the key had no cost scope, and one refused half kept the whole pull out. Here: the two halves fail apart, the products arrive without their
 * cost fields and the refusal is said, and every failure becomes one Arabic sentence. The database and the settings are doubles; the adapter is the real one.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ econ: [] as Row[], orders: [] as Row[] }));

vi.mock("@/server/db", () => ({
  db: {
    productEconomics: {
      findMany: async () => [],
      findUnique: async () => null,
      upsert: async ({ create }: Row) => void s.econ.push(create),
      updateMany: async () => ({}),
    },
    productAlias: { findMany: async () => [], upsert: async () => ({}) },
    campaign: { findMany: async () => [] },
    adAccount: { findMany: async () => [] },
    attributedOrder: { findMany: async () => [], deleteMany: async () => ({ count: 0 }), upsert: async ({ create }: Row) => void s.orders.push(create), groupBy: async () => [] },
    auditLog: { findFirst: async () => null },
    alert: { create: async () => ({}) },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (key: string) => (key === "truth.confirm_window_h" ? 24 : key === "oms.product_conflicts" ? [] : {}), setSetting: async () => 1 }));

import { syncOms } from "@/jobs/truth";
import { omsLastProblem, omsBackoff, lastOmsSync, versionSlot } from "@/jobs/oms-health";
import { omsErrorSentence } from "@/core/oms-error";
import { numbersReadiness, type SourceFacts } from "@/core/numbers-readiness";

const PRODUCT = { code: "TRF01", name: "ترياق" };
const ORDER = { order_id: "1", product_code: "TRF01", country: "SY", channel: "website", status: "new", created_at: "2026-11-30T08:00:00Z", order_value: "10.00", currency: "USD" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const refused = (scope: string) => json({ error: { code: "SCOPE_MISSING", message: "x", details: { required: scope } } }, 403);

/** An OMS whose two doors answer as told; every address asked is kept. */
function oms(doors: { products?: (url: URL) => Response; orders?: (url: URL) => Response }) {
  const asked: URL[] = [];
  const f = (async (input: string) => {
    const url = new URL(input);
    asked.push(url);
    if (url.pathname.endsWith("/products")) return (doors.products ?? (() => json({ items: [PRODUCT] })))(url);
    return (doors.orders ?? (() => json({ items: [ORDER], next_cursor: null })))(url);
  }) as unknown as typeof fetch;
  return { o: { baseUrl: "https://oms.example", token: "k", fetch: f, sleep: async () => {} }, asked };
}
const costless = (url: URL) => (url.searchParams.get("fields")!.includes("unit_cost_usd") ? refused("products.economics.read") : json({ items: [PRODUCT] }));

beforeEach(() => {
  s.econ = [];
  s.orders = [];
});

describe("the two halves of a pull fail apart", () => {
  it("a key without the cost scope still brings the products and the orders, and the refusal is said", async () => {
    const { o, asked } = oms({ products: costless });
    const r = await syncOms(o, new Date("2026-11-27T00:00:00Z"));
    expect(r).toMatchObject({ orders: 1, products: 1, costsRefused: "OMS /products answered 403 (SCOPE_MISSING products.economics.read)" });
    expect(s.econ).toHaveLength(1);
    expect(asked[1]!.searchParams.get("fields")).toBe("code,name,aliases,price_options");
  });

  it("orders that fail do not undo the products — and the run is a failed one, never a pull of zero orders", async () => {
    const { o } = oms({ orders: () => json({ error: { code: "INTERNAL" } }, 500) });
    await expect(syncOms(o, new Date("2026-11-27T00:00:00Z"))).rejects.toThrow("OMS /orders/attribution answered 500 (INTERNAL)");
    expect(s.econ).toHaveLength(1);
    expect(s.orders).toHaveLength(0);
  });

  it("a catalogue that fails does not keep the orders out", async () => {
    const { o } = oms({ products: () => json({}, 500) });
    const r = await syncOms(o, new Date("2026-11-27T00:00:00Z"));
    expect(r).toMatchObject({ orders: 1, products: 0, productsError: "OMS /products answered 500" });
    expect(s.orders).toHaveLength(1);
  });

  it("a key missing both permissions fails with both named", async () => {
    const { o } = oms({ products: costless, orders: () => refused("orders.attribution.read") });
    await expect(syncOms(o, new Date("2026-11-27T00:00:00Z"))).rejects.toThrow(/orders\.attribution\.read.*products\.economics\.read/);
    expect(s.econ).toHaveLength(1);
  });

  it("an answer in another shape is refused, not stored", async () => {
    const { o } = oms({ orders: () => json({ items: [{ ...ORDER, status: "lost" }] }) });
    await expect(syncOms(o, new Date("2026-11-27T00:00:00Z"))).rejects.toThrow(/status/);
    expect(s.orders).toHaveLength(0);
  });

  it("«too many requests» is waited out, and given up on after a few tries", async () => {
    let hits = 0;
    const once = oms({ orders: () => (++hits === 1 ? json({}, 429, { "retry-after": "1" }) : json({ items: [ORDER] })) });
    await expect(syncOms(once.o, new Date("2026-11-27T00:00:00Z"))).resolves.toMatchObject({ orders: 1 });
    const always = oms({ orders: () => json({}, 429) });
    await expect(syncOms(always.o, new Date("2026-11-27T00:00:00Z"))).rejects.toThrow("answered 429");
    expect(always.asked.filter((u) => u.pathname.endsWith("attribution"))).toHaveLength(4);
  });
});

describe("what the owner reads", () => {
  it("the production failure names the missing permission and where to add it, with no English key", () => {
    for (const raw of ["OMS /products answered 403", "OMS /products answered 403 (SCOPE_MISSING products.economics.read)"]) {
      const t = omsErrorSentence(raw);
      expect(t).toContain("قراءة تكلفة المنتج");
      expect(t).toContain("توكنات الأنظمة");
      expect(t).not.toMatch(/products\.|SCOPE|answered/);
    }
  });

  it("two missing permissions are said in one sentence", () => {
    const t = omsErrorSentence("OMS /orders/attribution answered 403 (SCOPE_MISSING orders.attribution.read) · OMS /products answered 403 (SCOPE_MISSING products.economics.read)");
    expect(t).toContain("قراءة مصدر الطلبات");
    expect(t).toContain("قراءة تكلفة المنتج");
  });

  it("never echoes what it does not know", () => {
    expect(omsErrorSentence("TypeError: cannot read secret_value of undefined")).toBe("ما انعرف السبب");
    expect(omsErrorSentence('[{"code":"invalid_value","path":["items",0,"status"],"message":"x"}]')).toBe("نظام الطلبات رد بشكل مش المتفق عليه: حالة الطلب");
    expect(omsErrorSentence("fetch failed")).toContain("ما قدرنا نوصل");
  });

  it("the numbers say the reason instead of «ما سحبنا لسا», and only while there is one", () => {
    const facts: SourceFacts = { now: "2026-11-30T15:00:00Z", metaLinked: false, spendYesterday: false, omsLinked: true, omsLastPullAt: null, productsWithoutBreakeven: 0, unmappedFolders: 0, productsWithoutName: 0, stockFresh: false };
    const orders = (f: SourceFacts) => numbersReadiness(f).find((i) => i.key === "orders")!.text;
    expect(orders({ ...facts, omsProblem: "التوكن ناقصه صلاحية" })).toBe("الطلبات ناقصة: ما انسحب من نظام الطلبات: التوكن ناقصه صلاحية");
    expect(orders(facts)).toBe("الطلبات ناقصة: ما سحبنا من نظام الطلبات لسا");
  });

  it("the last attempt's problem is the one said; a clean pull after it says nothing", () => {
    const at = (h: number) => new Date(`2026-11-30T${String(h).padStart(2, "0")}:05:00Z`);
    const failed = { status: "failed", startedAt: at(11), error: "OMS /products answered 403" };
    const waited = { status: "ok", startedAt: at(12), stats: { skipped: "backoff" } };
    expect(omsLastProblem([failed, waited])).toEqual({ half: "orders", error: "OMS /products answered 403" });
    expect(omsLastProblem([failed, { status: "ok", startedAt: at(13), stats: { orders: 3 } }])).toBeNull();
    expect(omsLastProblem([{ status: "ok", startedAt: at(13), stats: { orders: 3, costsRefused: "c" } }])).toEqual({ half: "costs", error: "c" });
    expect(lastOmsSync([failed, waited])).toBeNull();
    expect(omsBackoff([failed, waited], at(12)).failures).toBe(1);
  });

  it("a new version of the site has its own slot, so the old code's wait does not hold it; no version, no slot", () => {
    expect(versionSlot("abc1234")).toBe("version-abc1234");
    expect(versionSlot("")).toBeNull();
    expect(versionSlot(undefined)).toBeNull();
  });
});
