/**
 * The day control of the numbers (step 10-B): «اليوم لهلق» is a choice on the summary, the products and a product's page, the others are `comparePeriod`'s reading; today is compared with NOTHING (every «كنا» is «—», no
 * difference is drawn), and the loader does not hand an earlier side to the screens. Synthetic numbers.
 */
import { keepQuery } from "@/components/ui/tabs";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined }), usePathname: () => "/numbers", useSearchParams: () => new URLSearchParams("market=SY&p=0") }));

import { comparePeriod, dayWindow, homeTiles, nullSet, periodQuery, productCompares } from "@/core/compare";
import { SET_KEYS } from "@/core/numbers";
import { withoutPrev } from "@/lib/compare-view";
import { RangeLine } from "@/components/numbers/summary";
import { PeriodSwitcher } from "@/components/numbers/period-switcher";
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

describe("what the screens say for today", () => {
  it("the line under the control says there is no comparison; the other choices keep their two windows", () => {
    const today = render(h(RangeLine, { line: "x", range: { from: "2026-12-14", to: "2026-12-14" }, prev: null }));
    expect(today).toContain("بلا مقارنة");
    expect(today).not.toContain("ومقابلها");
    const week = render(h(RangeLine, { line: "x", range: { from: "2026-12-07", to: "2026-12-13" }, prev: { from: "2026-11-30", to: "2026-12-06" } }));
    expect(week).toContain("ومقابلها");
  });
  it("the control has the five choices, «اليوم لهلق» first", () => {
    const html = render(h(PeriodSwitcher, { period: "0", from: "2026-12-14", to: "2026-12-14", yesterday: "2026-12-13" }));
    expect(html.indexOf("اليوم لهلق")).toBeGreaterThan(-1);
    expect(html.indexOf("اليوم لهلق")).toBeLessThan(html.indexOf("أمس مقابل اللي قبله"));
  });
  it("the numbers tabs carry the choice in the address, and the summary does not read today twice", () => {
    expect(readFileSync("src/app/(app)/numbers/layout.tsx", "utf8")).toContain('keep={["market", "p", "from", "to"]}');
    // what the tabs do with that list: the choice rides along to the next tab, anything else does not
    const q = new URLSearchParams("p=0&market=JO&x=1");
    expect(keepQuery("/numbers/products", q, ["market", "p", "from", "to"])).toBe("/numbers/products?market=JO&p=0");
    expect(readFileSync("src/components/dashboard/numbers-tab.tsx", "utf8")).toMatch(/dayWindow\(search, now\)\.period !== "0"/);
  });
});
