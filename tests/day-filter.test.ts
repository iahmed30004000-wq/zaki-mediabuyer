/**
 * The day control of the numbers (step 10-B): «اليوم لهلق» is a choice on the summary, the products and a product's page, the others are `comparePeriod`'s reading; today is compared with NOTHING (every «كنا» is «—», no
 * difference is drawn), and the loader does not hand an earlier side to the screens. Synthetic numbers.
 */
import { describe, expect, it } from "vitest";
import { comparePeriod, dayWindow, homeTiles, nullSet, periodQuery, productCompares } from "@/core/compare";
import { SET_KEYS } from "@/core/numbers";
import { withoutPrev } from "@/lib/compare-view";
import type { SourceFacts } from "@/core/numbers-readiness";

const NOW = new Date("2026-12-14T09:00:00Z");
const facts = { now: NOW.toISOString(), omsLinked: true, metaLinked: true } as unknown as SourceFacts;
const set = () => ({ ...nullSet(), spend: 40, ordersIn: 10, costPerOrder: 4 });

describe("the days", () => {
  it("«اليوم لهلق» is today alone; every other choice is comparePeriod's own reading", () => {
    expect(dayWindow({ p: "0" }, NOW)).toMatchObject({ period: "0", from: "2026-12-14", to: "2026-12-14", days: 1, key: "custom" });
    for (const q of [{}, { p: "1" }, { p: "30" }, { p: "custom", from: "2026-12-01", to: "2026-12-30" }]) {
      const a = dayWindow(q, NOW);
      const b = comparePeriod(q, NOW);
      expect([a.from, a.to, a.days, a.period]).toEqual([b.from, b.to, b.days, b.period]);
    }
  });
  it("the address gives the choice back (so it carries from tab to tab)", () => {
    expect(periodQuery(dayWindow({ p: "0" }, NOW))).toBe("p=0");
    expect(periodQuery(dayWindow({}, NOW))).toBe("");
  });
});

describe("today has no earlier side", () => {
  it("nullSet holds a null for every figure, never zero", () => {
    const s = nullSet();
    expect(Object.keys(s).sort()).toEqual([...SET_KEYS].sort());
    expect(Object.values(s).every((v) => v === null)).toBe(true);
  });
  it("tiles built against it say «كنا» = «—» and draw no difference", () => {
    const tiles = homeTiles(set(), nullSet(), facts, { days: 1, toDay: "2026-12-14" });
    const orders = tiles.find((t) => t.key === "orders")!;
    expect(orders.now).toBe(10);
    expect(orders.was).toBeNull();
    expect(orders.delta).toBeNull();
    expect(orders.words).toBeNull();
  });
  it("the products' rows too", () => {
    const rows = productCompares([{ code: "P1", name: "P-one", current: set(), prev: nullSet(), breakeven: null, hasData: true }], null, facts, { days: 1, toDay: "2026-12-14" });
    expect(rows[0]!.orders.was).toBeNull();
    expect(rows[0]!.cost.delta).toBeNull();
  });
  it("withoutPrev empties only the earlier side, and the gaps of the earlier days with it", () => {
    const d = { totals: { current: set(), prev: set(), avg7: set() }, products: [{ code: "P1", current: set(), prev: set() }], prevSpendGapDays: ["2026-12-12"] } as unknown as Parameters<typeof withoutPrev>[0];
    const out = withoutPrev(d);
    expect(out.totals.current.ordersIn).toBe(10);
    expect(out.totals.prev.ordersIn).toBeNull();
    expect(out.products[0]!.current.ordersIn).toBe(10);
    expect(out.products[0]!.prev.ordersIn).toBeNull();
    expect(out.prevSpendGapDays).toEqual([]);
    expect(d.totals.prev.ordersIn).toBe(10); // the input is not changed
  });
});
