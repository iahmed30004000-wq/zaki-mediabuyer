/**
 * LEGO · L10 — the mechanical pieces the site runs itself (احسب · قارن · شيل المكرر · اختار أقوى · عدّ · وزّع · سمّي): the pure list operations, the bag that passes between pieces, and a whole chain walked in the worker.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanBag, cleanItems, compareNumbers, countItems, dedupeItems, itemKey, nameItems, splitItems, topItems } from "@/core/run-bag";
import { jobRow } from "./helpers/fake-db";
import { siteConfigFrom } from "@/core/step-exec";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, notices: [] as { body?: string }[], totals: { ordersIn: 118 as number | null } }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async (i: { body?: string }) => (h.notices.push(i), { created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({
  // today: 118; any other window: 100 (as a total)
  loadNumbers: async (q: { d?: string; from?: string; to?: string }) => ({ demo: false, totals: { current: { ordersIn: q.from && q.from !== q.to ? 700 : q.from && q.from < "2026-11-30" ? 100 : h.totals.ordersIn }, prev: {}, avg7: {} } }),
}));

import { executeWorkflow, type ExecDeps } from "@/server/step-exec";
import { ADAPTERS, adapterSupports } from "@/server/piece-adapters";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-11-30T10:00:00.000Z");
const deps = (): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => [], sleep: async () => undefined, now: () => NOW, telegram: null });

describe("the list operations", () => {
  const items = [{ name: "أ", score: 7 }, { name: "ب", score: 9 }, { name: "أ", score: 7 }, { name: "ج", score: 3 }];
  it("items are kept short: at most 200, 12 fields, no nested things", () => {
    expect(cleanItems([{ a: "x".repeat(300), n: 5, f: { deep: 1 }, ok: true }, "no", null])).toEqual([{ a: "x".repeat(120), n: 5, ok: true }]);
    expect(cleanItems(Array.from({ length: 300 }, (_, i) => ({ i }))).length).toBe(200);
    expect(cleanBag({ items: [{ a: 1 }], metric: { key: "ordersIn", value: NaN } })).toEqual({ items: [{ a: 1 }], metric: { key: "ordersIn", value: null } });
  });
  it("remove repeats: inside the list and against what was done before", () => {
    const r = dedupeItems(items, new Set([itemKey({ name: "ج" })]));
    expect(r.ok && r.items).toEqual([{ name: "أ", score: 7 }, { name: "ب", score: 9 }]);
    expect(r.ok && r.note).toContain("بقي 2 من 4");
  });
  it("pick top by a field; an item without it comes last; no field at all is a refusal, not a guess", () => {
    const r = topItems([...items, { name: "د" }], 2, "التقييم");
    expect(r.ok && r.items!.map((i) => i.name)).toEqual(["ب", "أ"]);
    expect(topItems([{ name: "x" }], 2, "التقييم").ok).toBe(false);
    expect(topItems(items, 2, "كلمة غريبة").ok).toBe(false);
    expect(topItems([{ price: 5 }, { price: 2 }], 1, "الأرخص")).toMatchObject({ ok: true, items: [{ price: 2 }] });
  });
  it("count per, split in turn, name with numbers", () => {
    expect(countItems([{ product: "a" }, { product: "a" }, { product: "b" }], "منتج")).toMatchObject({ ok: true, note: "2 منتج: a 2، b 1" });
    expect(splitItems(items, ["x", "y"], "بالدور")).toMatchObject({ ok: true, note: "وزّعنا 4: x 2، y 2" });
    expect(splitItems(items, ["x"], "حسب الأداء").ok).toBe(false);
    expect(nameItems([{}, {}], "اسم حملة")).toMatchObject({ ok: true, items: [{ name: "اسم حملة 1" }, { name: "اسم حملة 2" }] });
  });
  it("compare says nothing about a difference when a number is missing", () => {
    expect(compareNumbers("الطلبات", 118, 100, "مبارح")).toMatchObject({ note: "الطلبات: 118 مقابل 100 مبارح (+18٪)" });
    expect(compareNumbers("الطلبات", null, 100, "مبارح")).toMatchObject({ note: expect.stringContaining("ما بنحسب فرق") });
  });
});

describe("which pieces the site runs", () => {
  it("only the words it understands; money numbers never; pieces that need a system are not its", () => {
    expect(adapterSupports("calc", { metric: "ordersIn" })).toBe(true);
    expect(adapterSupports("calc", { metric: "expectedProfit" })).toBe(false);
    expect(adapterSupports("calc", { metric: "counter:likes" })).toBe(true);
    expect(adapterSupports("dedupe", { against: "شي تاني" })).toBe(false);
    expect(adapterSupports("dedupe", { against: "آخر 30 يوم" })).toBe(true);
    expect(adapterSupports("split", { actors: "a,b", how: "كلمة غريبة" })).toBe(false);
    expect(adapterSupports("read", { sys: "orders" })).toBe(false);
    expect(Object.keys(ADAPTERS).sort()).toEqual(["act", "calc", "compare", "count", "dedupe", "filter", "match", "msg", "name", "notify", "post", "read", "rows", "save", "split", "top", "watch"]);
  });
});

describe("a whole chain in the worker", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.notices.length = 0;
    await h.db.actor.create({ data: { key: "gem", name: "جيم", kind: "agent", active: true, thinks: true } });
  });
  const site = (id: string, piece: string, slots: Record<string, string>, type = "step") => ({ id, type, label: piece, permission: "green", piece, slots, executor: "system", assignee: "site" });

  it("احسب ← قارن ← نبّهني: the numbers are the site's own, the notice carries the comparison", async () => {
    const nodes = [site("a", "calc", { metric: "ordersIn" }), site("b", "compare", { with: "مبارح" }), site("c", "notify", { how: "برنّة" }, "notify")];
    await h.db.workflow.create({ data: { ...jobRow("job", ["a", "b", "c"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, ...nodes], edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "c" }] }, executor: "claude_mcp", assigneeKey: "gem", number: 1 } });
    const r = await executeWorkflow("job", owner, deps());
    expect(r.status).toBe("ok");
    expect(r.ran.map((x) => x.note)).toEqual(["الطلبات الداخلة اليوم: 118", "الطلبات الداخلة: 118 مقابل 100 مبارح (+18٪)", "انبعت إشعار للمالك"]);
    expect(h.notices[0]!.body).toContain("+18٪");
    expect(rows(h.db.workflowRun)[0]!.bag).toMatchObject({ metric: { key: "ordersIn", value: 118 } });
  });

  it("an unknown number is «—», never zero", async () => {
    h.totals.ordersIn = null;
    await h.db.workflow.create({ data: { ...jobRow("job", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, site("a", "calc", { metric: "ordersIn" })], edges: [{ from: "start", to: "a" }] }, executor: "claude_mcp", assigneeKey: "gem", number: 1 } });
    const r = await executeWorkflow("job", owner, deps());
    expect(r.ran[0]!.note).toContain("—");
    expect(rows(h.db.workflowRun)[0]!.bag).toMatchObject({ metric: { value: null } });
    h.totals.ordersIn = 118;
  });

  it("a list piece with no list before it fails in words and goes to the fallback", async () => {
    await h.db.workflow.create({ data: { ...jobRow("job", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, site("a", "top", { n: "3", by: "التقييم" })], edges: [{ from: "start", to: "a" }] }, executor: "claude_mcp", assigneeKey: "gem", number: 1 } });
    const r = await executeWorkflow("job", owner, deps());
    expect(r.status).toBe("waiting");
    expect(r.handedOver?.why).toContain("ما في قائمة");
    expect(rows(h.db.handoff)[0]).toMatchObject({ kind: "node_failed", assignee: "claude" });
  });
});
