/**
 * «وين كنا وكيف صرنا» read from the tables (v6 · P5): the window is the last seven COMPLETE days (ending yesterday) against the seven before; the facts the numbers stand on are read once and
 * hand the tiles their reasons; when nothing is there the readiness card stands in for four dashes. `loadNumbers` is the real numbers screen's reader — here it is a stand-in that hands back
 * sets, so what is held is the window, the one-call-two-windows rule and what is made of the facts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  numbers: vi.fn(),
  series: vi.fn(),
  token: true,
  oms: true,
  rows: { insight: null as unknown, pushed: null as unknown, oms: [] as unknown[], drive: null as unknown, stock: null as unknown },
}));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: h.numbers, loadSeriesMany: h.series }));
vi.mock("@/jobs/meta-sync", () => ({ metaToken: async () => (h.token ? "t" : null) }));
vi.mock("@/server/env", () => ({ omsLinked: () => h.oms }));
vi.mock("@/server/db", () => ({
  db: {
    insightDaily: { findFirst: vi.fn(async () => h.rows.insight) },
    productDay: { findFirst: vi.fn(async () => h.rows.pushed) },
    // the shared stand-in: the meta.sync read (D194: several rows, the first one that did not skip) and the oms.sync read are both findMany; drive.library is findFirst
    jobRun: { findMany: vi.fn(async (q: { where: { job: string } }) => (q.where.job === "meta.sync" ? (h.rows.drive ? [h.rows.drive] : []) : h.rows.oms)), findFirst: vi.fn(async () => h.rows.drive) },
    stockSnapshot: { findFirst: vi.fn(async () => h.rows.stock) },
    productEconomics: { count: vi.fn(async () => 3) },
  },
}));

import { SET_KEYS, type NumbersSet } from "@/core/numbers";
import { homeRange, loadCompare } from "@/lib/compare-view";
import { loadSourceFacts, productGaps } from "@/lib/source-facts";

const NOW = new Date("2026-11-22T09:00:00.000Z"); // Sunday 12:00 Amman
const set = (over: Partial<NumbersSet> = {}): NumbersSet => ({ ...Object.fromEntries(SET_KEYS.map((k) => [k, null])), ...over }) as NumbersSet;
const answer = (cur: NumbersSet, prev: NumbersSet, products: unknown[] = []) => ({ demo: false, totals: { current: cur, prev, avg7: prev }, products, target: null });

beforeEach(() => {
  h.numbers.mockReset();
  h.series.mockReset().mockResolvedValue({});
  h.token = true;
  h.oms = true;
  h.rows = { insight: { id: "i" }, pushed: null, oms: [{ status: "ok", startedAt: new Date("2026-11-22T08:00:00.000Z"), finishedAt: new Date("2026-11-22T08:01:00.000Z"), stats: { orders: 40 } }], drive: null, stock: { id: "s" } };
});

describe("the window", () => {
  it("seven days ending YESTERDAY — an unfinished day never takes part in a comparison", () => {
    const r = homeRange(NOW);
    expect(r).toMatchObject({ from: "2026-11-15", to: "2026-11-21", days: 7 });
  });

  it("one read of the numbers gives both windows: the same range is asked once, and the window before it comes from the answer", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70, spend: 700, costPerOrder: 10, confirmRate: 50 }), set({ ordersIn: 35, spend: 350, costPerOrder: 10, confirmRate: 40 })));
    const c = await loadCompare({ now: NOW });
    expect(h.numbers).toHaveBeenCalledTimes(1);
    expect(h.numbers.mock.calls[0]![0]).toEqual({ d: "custom", from: "2026-11-15", to: "2026-11-21" });
    expect(c.prev).toEqual({ from: "2026-11-08", to: "2026-11-14" });
    expect(c.range.days).toBe(7);
  });
});

describe("«اليوم لهلق» (step 10-B)", () => {
  it("one read of today alone, with the earlier side emptied: no window before it, every «كنا» is «—», no spend gap of earlier days", async () => {
    h.numbers.mockResolvedValue({ ...answer(set({ ordersIn: 12, spend: 60, costPerOrder: 5 }), set({ ordersIn: 40, spend: 300, costPerOrder: 7 }), [{ code: "P1", name: "P-one", current: set({ ordersIn: 12, costPerOrder: 5 }), prev: set({ ordersIn: 40, costPerOrder: 7 }), breakeven: null, hasData: true }]), prevSpendGapDays: ["2026-11-20"] });
    const c = await loadCompare({ now: NOW, period: { p: "0" } });
    expect(h.numbers).toHaveBeenCalledTimes(1);
    expect(h.numbers.mock.calls[0]![0]).toEqual({ d: "custom", from: "2026-11-22", to: "2026-11-22", noPrev: true });
    expect(c.period).toBe("0");
    expect(c.prev).toBeNull();
    expect(c.range.days).toBe(1);
    const orders = c.tiles.find((t) => t.key === "orders")!;
    expect([orders.now, orders.was, orders.words]).toEqual([12, null, null]);
    expect(c.tiles.every((t) => t.was === null && t.delta === null)).toBe(true);
    expect(c.products[0]!.orders.was).toBeNull();
    expect(c.facts.prevSpendGap ?? []).toEqual([]);
  });
  it("the other choices still read two windows, and never carry the flag", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 35 })));
    const c = await loadCompare({ now: NOW, period: { p: "1" } });
    expect(h.numbers.mock.calls[0]![0]).toEqual({ d: "custom", from: "2026-11-21", to: "2026-11-21" });
    expect(c.prev).toEqual({ from: "2026-11-20", to: "2026-11-20" });
  });
});

describe("the tiles", () => {
  it("six, with the day's averages for the orders and the spend, and the words of the difference", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70, confirmedDay: 35, spend: 2814, costPerOrder: 2.96, costPerConfirmedDay: 5.92, confirmRate: 57 }), set({ ordersIn: 56, confirmedDay: 28, spend: 3017, costPerOrder: 3.42, costPerConfirmedDay: 6.84, confirmRate: 50 })));
    const c = await loadCompare({ now: NOW });
    expect(c.tiles.map((t) => [t.key, t.now, t.was, t.words])).toEqual([
      ["orders", 10, 8, "أكتر 25%"],
      ["confirmedOrders", 5, 4, "أكتر 25%"],
      ["realCost", 2.96, 3.42, "أرخص 13%"],
      ["costConfirmedOrder", 5.92, 6.84, "أرخص 13%"],
      ["confirmRate", 57, 50, "أحسن 7 نقاط"],
      ["spend", 402, 431, "نزل 7%"],
    ]);
    expect(c.allMissing).toBe(false);
    expect(c.tiles.find((t) => t.key === "confirmRate")!.provisional).toBe(true);
  });

  it("nothing in: all six missing, each with its reason — and the readiness card is what the home draws", async () => {
    h.token = false;
    h.oms = false;
    h.rows = { insight: null, pushed: null, oms: [], drive: null, stock: null };
    h.numbers.mockResolvedValue(answer(set(), set()));
    const c = await loadCompare({ now: NOW });
    expect(c.allMissing).toBe(true);
    expect(c.tiles.map((t) => t.missing)).toEqual(["نظام الطلبات مش مربوط", "نظام الطلبات مش مربوط", "ميتا مش مربوطة", "ميتا مش مربوطة", "نظام الطلبات مش مربوط", "ميتا مش مربوطة"]);
    expect(c.readiness.filter((r) => !r.ok).map((r) => r.key)).toEqual(["spend", "orders", "breakeven", "stock"]);
  });

  it("only some missing: the tiles that have a number show it, the others say why — the card is not drawn", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 70 })));
    const c = await loadCompare({ now: NOW });
    expect(c.allMissing).toBe(false);
    expect(c.tiles.find((t) => t.key === "orders")!.now).toBe(10);
    expect(c.tiles.find((t) => t.key === "spend")!.missing).toBe("ما في صرف مسجّل للفترة");
  });
});

describe("loadSourceFacts — read once, nothing made up", () => {
  it("reads Meta's token, yesterday's spend (Meta's rows or what Claude pushed), the last REAL OMS pull, the folders with no product and the stock", async () => {
    h.rows.insight = null;
    h.rows.pushed = { id: "p" };
    h.rows.drive = { stats: { unmappedFolders: ["a", "b", "c"] } };
    // a slot that was skipped (no `orders` in its stats) is not a pull
    h.rows.oms = [
      { status: "ok", startedAt: new Date("2026-11-22T08:30:00.000Z"), finishedAt: null, stats: { skipped: true } },
      { status: "ok", startedAt: new Date("2026-11-22T06:00:00.000Z"), finishedAt: new Date("2026-11-22T06:02:00.000Z"), stats: { orders: 12 } },
    ];
    const f = await loadSourceFacts({ now: NOW, products: [{ code: "A", name: "ماء", hasData: true, breakeven: null }, { code: "B", name: "KAMAA", hasData: true, breakeven: 4 }, { code: "C", name: "C", hasData: false, breakeven: null }] });
    expect(f).toEqual({
      now: NOW.toISOString(),
      metaLinked: true,
      metaLastSyncAt: null,
      spendYesterday: true,
      omsLinked: true,
      omsLastPullAt: "2026-11-22T06:02:00.000Z",
      omsProblem: null,
      productsWithoutBreakeven: 1,
      productsKnown: 3,
      productsChecked: 2,
      unmappedFolders: 3,
      productsWithoutName: 1,
      stockFresh: true,
    });
  });

  it("a fresh site: nothing is linked, nothing pulled, nothing pushed — each fact says so", async () => {
    h.token = false;
    h.oms = false;
    h.rows = { insight: null, pushed: null, oms: [], drive: null, stock: null };
    const f = await loadSourceFacts({ now: NOW });
    expect(f).toMatchObject({ metaLinked: false, spendYesterday: false, omsLinked: false, omsLastPullAt: null, unmappedFolders: 0, stockFresh: false, productsWithoutBreakeven: 0 });
  });

  it("the products' gaps count only the ones that have numbers in the window; a Latin name is a name with no Arabic", () => {
    expect(productGaps([{ code: "A", name: "ماء الكمأة", hasData: true, breakeven: 4 }, { code: "B", name: "B", hasData: true, breakeven: null }, { code: "C", name: "C", hasData: false, breakeven: null }])).toEqual({ withoutBreakeven: 1, withoutName: 1 });
  });
});

describe("P6 — the period, the line of each tile, the products, the road of an order, the mark of the source", () => {
  const prod = (code: string, name: string, cost: number, prevCost: number, breakeven: number | null) => ({ code, name, current: set({ costPerOrder: cost, ordersIn: 70 }), prev: set({ costPerOrder: prevCost, ordersIn: 56 }), breakeven, hasData: true });

  it("the period of the address is the window: 30 days ends yesterday, the one before it is the same length, and the numbers are asked for exactly that range", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 70 })));
    const c = await loadCompare({ now: NOW, period: { p: "30" } });
    expect(c.period).toBe("30");
    expect(c.range).toMatchObject({ from: "2026-10-23", to: "2026-11-21", days: 30 });
    expect(c.prev).toEqual({ from: "2026-09-23", to: "2026-10-22" });
    expect(h.numbers.mock.calls[0]![0]).toEqual({ d: "custom", from: "2026-10-23", to: "2026-11-21" });
    expect(h.numbers).toHaveBeenCalledTimes(1);
  });

  it("the thirty days of the six tiles are read ONCE for all of them and each tile carries its own line", async () => {
    const line = Array.from({ length: 30 }, (_, i) => i);
    h.series.mockResolvedValue({ orders: line, confirmedOrders: line, realCost: line, costConfirmedOrder: line, confirmRate: line, spend: line });
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70, costPerOrder: 3, confirmRate: 50, spend: 700 }), set({ ordersIn: 70, costPerOrder: 3, confirmRate: 50, spend: 700 })));
    const c = await loadCompare({ now: NOW });
    expect(h.series).toHaveBeenCalledTimes(1);
    expect(h.series.mock.calls[0]![0]).toEqual(["orders", "confirmedOrders", "realCost", "costConfirmedOrder", "confirmRate", "spend"]);
    expect(c.tiles.every((t) => t.series.length === 30)).toBe(true);
    expect(c.series.realCost).toHaveLength(30);
  });

  it("a line that cannot be read never takes the numbers down: the tiles are complete, without it; `series: false` does not ask for it at all", async () => {
    h.series.mockRejectedValue(new Error("tables down"));
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 56 })));
    const c = await loadCompare({ now: NOW });
    expect(c.tiles.find((t) => t.key === "orders")).toMatchObject({ now: 10, series: [] });
    h.series.mockClear();
    await loadCompare({ now: NOW, series: false });
    expect(h.series).not.toHaveBeenCalled();
  });

  it("the products with their words and their verdict, the road of an order out of 100, the target and the one break-even they share", async () => {
    const cur = set({ ordersIn: 200, confirmed: 114, shippedOrders: 104, delivered: 82, costPerOrder: 2.5 });
    const was = set({ ordersIn: 100, confirmed: 50, shippedOrders: 44, delivered: 36 });
    h.numbers.mockResolvedValue({ ...answer(cur, was, [prod("A", "حرير", 2.4, 2.9, 4), prod("B", "ندبات", 4.6, 4, 4)]), target: 3 });
    const c = await loadCompare({ now: NOW });
    expect(c.products.map((p) => [p.code, p.cost.words, p.verdict.key])).toEqual([["A", "أرخص 17%", "win"], ["B", "أغلى 15%", "lose"]]);
    expect(c.funnel.map((s) => [s.key, s.now, s.was])).toEqual([["in", 100, 100], ["confirmed", 57, 50], ["shipped", 52, 44], ["delivered", 41, 36]]);
    expect(c.target).toBe(3);
    expect(c.breakeven).toBe(4); // both products have the same break-even: the red line can be drawn over the total
  });

  it("break-evens that differ: no red line over the total", async () => {
    h.numbers.mockResolvedValue({ ...answer(set({ ordersIn: 70 }), set({ ordersIn: 70 }), [prod("A", "أ", 2, 2, 4), prod("B", "ب", 2, 2, 5)]), target: null });
    const c = await loadCompare({ now: NOW });
    expect(c.breakeven).toBeNull();
    expect(c.target).toBeNull();
  });

  it("the mark of the source follows the OMS: it answered an hour ago → «حقيقي»; silent for hours → every tile from it is «تقدير», the spend stays Meta's, and the line says so", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70, spend: 700, costPerOrder: 10, confirmRate: 50 }), set({ ordersIn: 70, spend: 700, costPerOrder: 10, confirmRate: 50 })));
    const fresh = await loadCompare({ now: NOW });
    expect(fresh.tiles.map((t) => t.source)).toEqual(["real", "real", "real", "real", "real", "meta"]);
    expect(fresh.freshness.oms.kind).toBe("real");
    h.rows.oms = [{ status: "ok", startedAt: new Date("2026-11-22T01:00:00.000Z"), finishedAt: new Date("2026-11-22T01:02:00.000Z"), stats: { orders: 40 } }];
    const silent = await loadCompare({ now: NOW });
    expect(silent.tiles.map((t) => t.source)).toEqual(["estimate", "estimate", "estimate", "estimate", "estimate", "meta"]);
    expect(silent.freshness.line).toContain("الطلبات تقدير");
  });

  it("D194: a meta.sync that SKIPPED (no token yet) is not a sync: «آخر سحب» never counts it", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 70 })));
    h.rows.drive = { finishedAt: new Date("2026-11-22T08:30:00.000Z"), startedAt: new Date("2026-11-22T08:29:00.000Z"), stats: { skipped: "no Meta token yet" } };
    expect((await loadCompare({ now: NOW })).facts.metaLastSyncAt).toBeNull();
  });

  it("the age of Meta's last good sync is read for the line (one more single-row read)", async () => {
    h.numbers.mockResolvedValue(answer(set({ ordersIn: 70 }), set({ ordersIn: 70 })));
    h.rows.drive = { finishedAt: new Date("2026-11-22T08:30:00.000Z"), startedAt: new Date("2026-11-22T08:29:00.000Z"), stats: null };
    const c = await loadCompare({ now: NOW });
    expect(c.facts.metaLastSyncAt).toBe("2026-11-22T08:30:00.000Z");
    expect(c.freshness.meta.ageText).toBe("قبل 30 دقيقة");
  });
});
