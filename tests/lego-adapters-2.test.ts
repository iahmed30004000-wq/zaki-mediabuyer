/**
 * LEGO · L17 — the rest of the pieces the site runs by itself: keep only (on item fields), match, split by performance (with the fall back to equal), and compare with the owner's campaign rules.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { filterItems, matchItems, parseItemCond, shares, splitByPerformance, type Item } from "@/core/run-bag";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, rules: { targetCost: 5 as number | null, scale: { maxCost: null as number | null } } }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/server/rules", () => ({ getRules: async () => ({ rules: h.rules }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: { costPerOrder: 6 }, prev: {}, avg7: {} }, products: [] }) }));

import { ADAPTERS, adapterSupports } from "@/server/piece-adapters";

const NOW = new Date("2026-11-30T10:00:00Z");
const ctx = (slots: Record<string, string>, bag: object) => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "a", type: "step", label: "x", slots } as never, prev: null, bag, now: NOW });

describe("keep only", () => {
  const items: Item[] = [{ name: "أ", score: 9, price: 3, بلد: "الأردن" }, { name: "ب", score: 4, price: 8, بلد: "سوريا" }, { name: "ج", price: 1 }];
  it("reads the tests on a field", () => {
    expect(parseItemCond("score > 7")).toEqual({ field: "score", op: ">", value: "7" });
    expect(parseItemCond("price أقل من 5")).toEqual({ field: "price", op: "<", value: "5" });
    expect(parseItemCond("بلد = الأردن")).toEqual({ field: "بلد", op: "=", value: "الأردن" });
    expect(parseItemCond("name فيه أ")).toEqual({ field: "name", op: "has", value: "أ" });
    expect(parseItemCond("set:costPerOrder > 5")).toBeNull();
    expect(parseItemCond("كلام")).toBeNull();
  });
  it("keeps what passes; an item without the field never passes and is counted", () => {
    const r = filterItems(items, parseItemCond("score > 7")!);
    expect(r.ok && r.items).toEqual([items[0]]);
    expect(r.ok && r.note).toBe("بقي 1 من 3 (1 بلا «score»)");
    expect(filterItems(items, parseItemCond("بلد = سوريا")!)).toMatchObject({ ok: true, items: [items[1]] });
    expect(filterItems(items, parseItemCond("price <= 3")!)).toMatchObject({ items: [items[0], items[2]] });
  });
});

describe("match and split by performance", () => {
  it("match marks each item and says how many did not match", () => {
    const r = matchItems([{ id: "a" }, { id: "b" }], [{ id: "b" }]);
    expect(r).toMatchObject({ ok: true, items: [{ id: "a", matched: false }, { id: "b", matched: true }], note: "طابق 1 من 2، وما طابق 1" });
  });
  it("shares add up and favour the bigger weight", () => {
    expect(shares(10, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(10);
    expect(shares(10, [3, 1])).toEqual([8, 2]);
    expect(shares(5, [0, 0])).toEqual([0, 0]);
  });
  it("by performance: the one who finished more gets more; with nothing known it is equal and says so", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: i }));
    const r = splitByPerformance(items, ["a", "b"], { a: 9, b: null });
    expect(r.ok && r.items!.filter((i) => i.owner === "a").length).toBeGreaterThan(r.ok ? r.items!.filter((i) => i.owner === "b").length : 0);
    expect(r.ok && r.items!.length).toBe(10);
    const eq = splitByPerformance(items, ["a", "b"], { a: null, b: null });
    expect(eq.ok && eq.note).toContain("بالتساوي");
    expect(splitByPerformance(items, [], {}).ok).toBe(false);
  });
});

describe("what the site now runs", () => {
  it("which words it understands", () => {
    expect(adapterSupports("filter", { cond: "score > 7" })).toBe(true);
    expect(adapterSupports("filter", { cond: "set:costPerOrder > 5" })).toBe(false);
    expect(adapterSupports("match", { what: "الشيت" })).toBe(true);
    expect(adapterSupports("split", { actors: "a", how: "حسب الأداء" })).toBe(true);
    expect(adapterSupports("compare", { with: "مرجع القواعد" })).toBe(true);
    expect(adapterSupports("dedupe", { against: "الشيت" })).toBe(true);
    expect(adapterSupports("dedupe", { against: "شي تاني" })).toBe(false);
  });
});

describe("the adapters", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.rules = { targetCost: 5, scale: { maxCost: null } };
  });

  it("compare with the rules' reference: the number now against the owner's own number; no reference written is said; a number with none goes to someone", async () => {
    const run = (key: string) => ADAPTERS.compare!.run(ctx({ with: "مرجع القواعد" }, { metric: { key, value: 6, label: "تكلفة الطلب" } }) as never);
    expect(await run("costPerOrder")).toMatchObject({ ok: true, note: "تكلفة الطلب: 6 مقابل 5 مرجع القواعد (+20٪)" });
    expect(await run("costPerConfirmed")).toMatchObject({ ok: true, note: expect.stringContaining("المرجع مش مكتوب") });
    expect(await run("spend")).toMatchObject({ ok: false, error: expect.stringContaining("ما إلها رقم بقواعد الحملات") });
  });
  it("match and dedupe against a list a reader left; with no list they fail in words", async () => {
    const bag = { items: [{ id: "a" }, { id: "b" }], lists: { "الشيت": [{ id: "b" }] } };
    expect(await ADAPTERS.match!.run(ctx({ what: "الشيت" }, bag) as never)).toMatchObject({ ok: true, note: "طابق 1 من 2، وما طابق 1" });
    expect(await ADAPTERS.dedupe!.run(ctx({ against: "الشيت" }, bag) as never)).toMatchObject({ ok: true, bag: { items: [{ id: "a" }] } });
    expect(await ADAPTERS.match!.run(ctx({ what: "البنك" }, bag) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما في قائمة") });
    expect(await ADAPTERS.dedupe!.run(ctx({ against: "البنك" }, bag) as never)).toMatchObject({ ok: false });
  });
  it("filter runs on the previous list; split by performance reads what each one finished", async () => {
    expect(await ADAPTERS.filter!.run(ctx({ cond: "score > 7" }, { items: [{ score: 9 }, { score: 1 }] }) as never)).toMatchObject({ ok: true, bag: { items: [{ score: 9 }] } });
    await h.db.workflowRun.create({ data: { workflowId: "w1", ref: "x1", status: "ok", doneBy: "gem", startedAt: new Date(NOW.getTime() - 86_400_000), nodeStates: {} } });
    await h.db.workflowRun.create({ data: { workflowId: "w1", ref: "x2", status: "ok", doneBy: "gem", startedAt: new Date(NOW.getTime() - 86_400_000), nodeStates: {} } });
    const r = await ADAPTERS.split!.run(ctx({ actors: "gem,claude", how: "حسب الأداء" }, { items: Array.from({ length: 6 }, (_, i) => ({ id: i })) }) as never);
    expect(r.ok && r.note).toContain("حسب الأداء");
    expect(r.ok && r.bag!.items!.filter((i) => i.owner === "gem").length).toBeGreaterThan(3);
    const none = await ADAPTERS.split!.run(ctx({ actors: "x,y", how: "حسب الأداء" }, { items: [{ id: 1 }, { id: 2 }] }) as never);
    expect(none.ok && none.note).toContain("بالتساوي");
  });
});
