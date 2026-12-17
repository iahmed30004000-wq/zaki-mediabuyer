/** D364 · «قارن»: the pure comparison (best per number, ties and missing numbers never win), the toggle, and what the card and the dialog show. */
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/ads", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }), ToastProvider: ({ children }: { children: unknown }) => children }));

import { MAX_COMPARE, compareGroups, toggleCompare } from "@/core/group-compare";
import type { GroupView } from "@/core/ad-groups";
import { CompareBody } from "@/components/ads/groups/compare-groups-dialog";
import { GroupCard, type GroupActions } from "@/components/ads/groups/group-card";

const g = (id: string, o: Partial<GroupView> = {}): GroupView => ({
  id, account: "act_1", market: "SY", campaignId: "c", campaignName: "c", name: { product: "حرير", page: "SP", asNumber: id.slice(-2), startDay: null }, rawName: `AS${id.slice(-2)}`, productCode: "KAM01", status: "ACTIVE" as never, running: true,
  spend: 100, budget: 20, orders: 40, costPerOrder: 2.5, clicks: 400, impressions: 9000, confirmed: 30, delivered: 20, profit: 30, verdict: "success", canScale: true, videos: [],
  accountName: null, readOnly: null, lastRaiseBefore: null, metaUrl: null, canResume: false, dollars: true, pinned: false, ...o,
} as unknown as GroupView);
const row = (rows: ReturnType<typeof compareGroups>, key: string) => rows.find((r) => r.key === key)!;

describe("the comparison", () => {
  it("the better group per number: the lowest cost, the most orders; spend, budget and clicks are numbers, not a result", () => {
    const rows = compareGroups([g("111101", { costPerOrder: 3.5, orders: 20 }), g("111102", { costPerOrder: 2.1, orders: 25 }), g("111103", { costPerOrder: 4, orders: 10 })]);
    expect(row(rows, "costPerOrder")).toMatchObject({ values: [3.5, 2.1, 4], best: 1 });
    expect(row(rows, "orders").best).toBe(1);
    for (const k of ["spend", "budget", "clicks", "impressions", "videos"]) expect(row(rows, k).best, k).toBeNull();
  });
  it("a tie has no best; a missing number shows nothing and never wins; one number alone is not a comparison", () => {
    const rows = compareGroups([g("111101", { costPerOrder: 2, orders: null }), g("111102", { costPerOrder: 2, orders: 5 })]);
    expect(row(rows, "costPerOrder").best).toBeNull();
    expect(row(rows, "orders")).toMatchObject({ values: [null, 5], best: null });
    const lone = compareGroups([g("111101", { costPerOrder: null }), g("111102", { costPerOrder: 3 })]);
    expect(row(lone, "costPerOrder")).toMatchObject({ values: [null, 3], best: null });
  });
  it("a cost of zero is not a win", () => {
    expect(row(compareGroups([g("111101", { costPerOrder: 0 }), g("111102", { costPerOrder: 3 })]), "costPerOrder").best).toBeNull();
  });
  it("never more than three groups are read", () => {
    expect(row(compareGroups([g("111101"), g("111102"), g("111103"), g("111104")]), "spend").values.length).toBe(MAX_COMPARE);
  });
  it("a press joins up to the most, leaves on a second press, and a press past the most changes nothing and says it is full", () => {
    let p = toggleCompare([], "a").picked;
    p = toggleCompare(p, "b").picked;
    p = toggleCompare(p, "c").picked;
    expect(p).toEqual(["a", "b", "c"]);
    expect(toggleCompare(p, "d")).toEqual({ picked: ["a", "b", "c"], full: true });
    expect(toggleCompare(p, "b")).toEqual({ picked: ["a", "c"], full: false });
  });
});

const a: GroupActions = { toggle: () => undefined, budget: () => undefined, hide: () => undefined, pin: () => undefined, log: () => undefined, chart: () => undefined, copy: () => undefined, build: () => undefined, compare: () => undefined, rename: () => undefined, setProduct: () => undefined };

describe("the numbers explain themselves", () => {
  it("the budget and the delivered count carry their own «ليش؟», and no two rows read as one thing", () => {
    const rows = compareGroups([g("111101"), g("111102")]);
    expect(row(rows, "budget").term).toBe("budgetDaily");
    expect(row(rows, "delivered").term).toBe("deliveredN");
    expect(row(rows, "orders").label).not.toBe(row(rows, "confirmed").label);
  });
});

describe("what is shown", () => {
  it("the card has a «قارن» box, ticked when the group is in the comparison", () => {
    const out = (compared: boolean) => render(h(GroupCard, { g: g("111101"), days: 3, open: false, onOpen: () => undefined, a, hidden: false, busy: false, compared }));
    expect(out(false)).toContain("قارن");
    expect(out(true)).toMatch(/checked/);
    expect(out(false)).not.toMatch(/checked/);
  });
  it("the dialog names every group, shows one block per number, and marks the better one «الأحسن»", () => {
    const html = render(h(CompareBody, { groups: [g("111101", { costPerOrder: 3 }), g("111102", { costPerOrder: 2 })] }));
    expect(html).toContain("AS01");
    expect(html).toContain("AS02");
    expect(html).toContain("تكلفة الطلب");
    expect(html).toContain("الأحسن");
    // the best value is green and every value has its group's name beside it
    expect(html).toContain("text-ok");
    expect((html.match(/AS02/g) ?? []).length).toBeGreaterThan(1);
  });
});

// ───────────── «ارسمهم»: the groups' days on one chart ─────────────

import { chartOf } from "@/core/group-compare";
import { AxisRow, CompareChart } from "@/components/ads/groups/compare-chart";
import type { SeriesDay } from "@/core/ads-series";

const day = (d: string, spend: number | null, purchases: number | null): SeriesDay => ({ day: d, spend, purchases });

describe("the chart", () => {
  it("lines the groups up by DATE (not by position), on one scale from zero, a missing day a gap, and adds up each line", () => {
    const a = [day("2026-12-15", 10, 1), day("2026-12-16", 30, 2), day("2026-12-17", null, null)];
    const b = [day("2026-12-16", 20, 5), day("2026-12-17", 40, 6)];
    const c = chartOf([a, b], "spend");
    expect(c.days).toEqual(["2026-12-15", "2026-12-16", "2026-12-17"]);
    expect(c.lines).toEqual([[10, 30, null], [null, 20, 40]]);
    expect(c.domain).toEqual([0, 40]);
    expect(c.totals).toEqual([40, 60]);
    expect(chartOf([a, b], "purchases").totals).toEqual([3, 11]);
  });
  it("every number zero: the scale is only drawn, and it says so", () => {
    expect(chartOf([[day("2026-12-16", 0, 0), day("2026-12-17", 0, 0)]], "spend")).toMatchObject({ allZero: true, domain: [0, 1] });
    expect(chartOf([[day("2026-12-16", 0, 3)]], "purchases").allZero).toBe(false);
    const html = render(h(AxisRow, { days: ["2026-12-04", "2026-12-17"], top: null, unit: "$", metric: "spend" }));
    expect(html).toContain("كلها صفر");
  });
  it("the oldest day is FIRST in the row under the chart (the right edge on an Arabic page, where the chart starts), the newest last", () => {
    const html = render(h(AxisRow, { days: ["2026-12-04", "2026-12-10", "2026-12-17"], top: 40, unit: "$", metric: "spend" }));
    const t = html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    expect(t.indexOf("4/12")).toBeLessThan(t.indexOf("17/12"));
    expect(t).toContain("الأعلى");
  });
  it("a group whose days did not come is a line with no numbers and no total; nobody having a number means no scale", () => {
    const c = chartOf([[day("2026-12-16", 5, 1)], null], "spend");
    expect(c.lines[1]).toEqual([null]);
    expect(c.totals).toEqual([5, null]);
    expect(chartOf([null, null], "spend")).toMatchObject({ domain: null, days: [], totals: [null, null] });
    expect(chartOf([[day("2026-12-16", null, null)]], "spend").domain).toBeNull();
  });
  it("the component names every group, offers the two things to draw, says it is reading the days, and reads them through the series door (never a raw fetch)", () => {
    const html = render(h(CompareChart, { ids: ["111111", "222222"], names: ["حرير AS01", "حرير AS02"] }));
    expect(html).toContain("ارسمهم");
    expect(html).toContain("حرير AS01");
    expect(html).toContain("حرير AS02");
    expect(html).toContain("الصرف باليوم");
    expect(html).toContain("شراء البكسل باليوم");
    expect(html).toContain("عم نقرا الأيام");
    const src = readFileSync("src/components/ads/groups/compare-chart.tsx", "utf8");
    expect(src).toContain("/api/ads/series?id=");
    expect(src).not.toMatch(/[^a-zA-Z]fetch\(/);
    // told apart without the colour: solid · dashed · dotted
    expect(src).toContain("strokeDasharray");
    expect(readFileSync("src/components/ads/groups/compare-groups-dialog.tsx", "utf8")).toContain("<CompareChart");
  });
});
