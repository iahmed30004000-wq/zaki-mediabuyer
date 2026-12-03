/**
 * LEGO · L20 — the orders system as a piece the site reads itself: counts and totals only. No order, no customer, no phone, no address and no money figure leaves it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dryRun, planPiece } from "@/core/piece-run";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, asked: [] as string[], demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({
  loadNumbers: async (q: { d?: string }) => {
    h.asked.push(q.d ?? "");
    return {
      demo: h.demo,
      totals: { current: {}, prev: {}, avg7: {} },
      products: [
        { name: "منتج أ", current: { ordersIn: 40, confirmed: 30, rejected: 5, cancelled: 2, shippedOrders: 25, delivered: 20, returned: 3, confirmRate: 85.7, spend: 120, expectedProfit: 300, aov: 22, uniqueCustomers: 38 } },
        { name: "منتج ب", current: { ordersIn: 0, confirmed: null, rejected: null } },
      ],
    };
  },
}));

import { ADAPTERS, adapterMissing, adapterSupports, ordersView } from "@/server/piece-adapters";

const NOW = new Date("2026-11-30T10:00:00Z");
const ctx = (slots: Record<string, string>, bag: object = {}) => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, prev: null, bag, now: NOW });
const saved = { ...process.env };

beforeEach(async () => {
  h.asked.length = 0;
  h.demo = false;
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "x";
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("the orders system", () => {
  it("the views it understands", () => {
    expect(ordersView("طلبات اليوم")).toBe("today");
    expect(ordersView("طلبات مبارح")).toBe("yesterday");
    expect(ordersView("آخر 7 أيام")).toBe("7d");
    expect(ordersView("x", "7d")).toBe("7d");
    expect(ordersView("شي غريب")).toBeNull();
    expect(adapterSupports("read", { sys: "orders", what: "طلبات اليوم" })).toBe(true);
    expect(adapterSupports("read", { sys: "email", what: "x" })).toBe(false);
  });
  it("a line per product with counts and the confirmation rate — and nothing else", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "orders", what: "طلبات اليوم" }) as never);
    expect(r).toMatchObject({ ok: true, note: "2 منتج بـ«طلبات اليوم» من نظام الطلبات" });
    const items = (r as { bag: { items: Record<string, unknown>[] } }).bag.items;
    expect(items[0]).toEqual({ product: "منتج أ", orders: 40, confirmed: 30, rejected: 5, cancelled: 2, shipped: 25, delivered: 20, returned: 3, confirmRate: 85.7 });
    expect(items[1]).toEqual({ product: "منتج ب", orders: 0 });
    const text = JSON.stringify(items);
    for (const banned of ["spend", "Profit", "aov", "uniqueCustomers", "phone", "address", "name\":\"", "customer"]) expect(text).not.toContain(banned);
    expect(h.asked).toEqual(["today"]);
  });
  it("the object's own ref decides the view; an unknown view is refused in words; demo numbers are not read", async () => {
    await h.db.systemObject.create({ data: { system: "orders", capability: "read", label: "عرض الأسبوع", ref: "7d", active: true } });
    await ADAPTERS.read!.run(ctx({ sys: "orders", what: "عرض الأسبوع" }) as never);
    expect(h.asked).toEqual(["7d"]);
    expect(await ADAPTERS.read!.run(ctx({ sys: "orders", what: "شي" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("مش عرض") });
    h.demo = true;
    expect(await ADAPTERS.read!.run(ctx({ sys: "orders", what: "طلبات اليوم" }) as never)).toMatchObject({ ok: false });
  });
  it("it is a list that the pieces after it work on, and a list by name for matching", async () => {
    const r = await ADAPTERS.read!.run(ctx({ sys: "orders", what: "طلبات اليوم" }) as never);
    const bag = (r as { bag: { items: object[]; lists: Record<string, object[]> } }).bag;
    expect(bag.items).toHaveLength(2);
    expect(Object.keys(bag.lists)).toEqual(["طلبات اليوم"]);
  });
  it("without the link: «ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS» — at the plan, in «جرّبها», and if it runs", async () => {
    delete process.env.OMS_BASE_URL;
    expect(adapterMissing("read", { sys: "orders", what: "x" })).toBe("ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS");
    const node = { id: "a", type: "step", label: "x", permission: "green", piece: "read", slots: { sys: "orders", what: "طلبات اليوم" }, executor: "system", assignee: "site" } as never;
    expect(planPiece(node, { adapters: adapterSupports, missing: adapterMissing })).toMatchObject({ mode: "handoff", assignee: "owner", reason: "ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS" }); // T4 · D144: it STOPS for the owner
    expect(dryRun([node], { adapters: adapterSupports, missing: adapterMissing }, { names: {}, systems: [{ key: "orders", name: "نظام الطلبات", active: true }], rules: [], workflowKey: "j" })[0]!.missing).toContain("ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS");
    expect(await ADAPTERS.read!.run(ctx({ sys: "orders", what: "طلبات اليوم" }) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS" });
  });
});
