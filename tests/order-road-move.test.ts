/**
 * Step 10-D: the old «التأكيد والشحن» page's order road (by number) and leak moved under «الخلاصة» and take the days the control chose. They are not on the old page any more, and the page says where they went.
 * Synthetic numbers only.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const k = vi.hoisted(() => ({ windows: [] as unknown[], series: [] as { days: number; endDay: string }[], landed: null as { value: number } | null }));
const set = (o: Record<string, number | null>) => ({ ordersIn: 100, confirmed: 60, shippedOrders: 50, delivered: 30, ...o });
const data = (cur: Record<string, number | null>) => ({ demo: false, deliveredNoShipDate: 0, totals: { current: set(cur) } });

vi.mock("@/lib/compare-view", () => ({ loadWindowNumbers: vi.fn(async (w: unknown) => { k.windows.push(w); return data({}); }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: vi.fn(async () => data({})) }));
vi.mock("@/server/ops", () => ({
  latestMetric: vi.fn(async () => k.landed),
  metricSeries: vi.fn(async (_j: string, _key: string, days: number, now: Date) => {
    k.series.push({ days, endDay: ammanKey(now) });
    return Array.from({ length: days }, (_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, "0")}`, value: i }));
  }),
}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ currentCaller: vi.fn(async () => null) }));
vi.mock("@/server/orders", () => ({ listOrders: vi.fn(async () => []) }));
vi.mock("@/lib/jobs-view", () => ({ loadJobs: vi.fn(async () => []) }));
vi.mock("@/lib/source-facts", () => ({ loadSourceFacts: vi.fn(async () => ({})) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, replace: () => undefined }), usePathname: () => "/numbers", useSearchParams: () => new URLSearchParams() }));

import { ammanKey } from "@/core/dates";
import { pathWithMarket } from "@/core/markets";
import { FunnelSection, LeakSection } from "@/components/ops/ops-sections";

const today = { period: "0", from: "2026-12-14", to: "2026-12-14", days: 1 };
const week = { period: "7", from: "2026-12-07", to: "2026-12-13", days: 7 };

beforeEach(() => {
  k.windows = [];
  k.series = [];
  k.landed = null;
});

describe("the order road by number", () => {
  it("reads the days the control chose, through the summary's own loader, and says which days", async () => {
    const html = render(await FunnelSection({ window: today, now: new Date("2026-12-14T09:00:00Z") }));
    expect(k.windows).toEqual([today]);
    expect(html).toContain("الطلبات بالعدد");
    expect(html).toContain("اليوم لهلق");
    expect(html).toContain("60% من اللي قبله"); // confirmed ÷ came in
    const w = render(await FunnelSection({ window: week }));
    expect(w).toContain("آخر 7 أيام");
    expect(render(await FunnelSection({ window: { period: "1", from: "2026-12-13", to: "2026-12-13", days: 1 } }))).toContain("أمس");
    expect(render(await FunnelSection({ window: { period: "custom", from: "2026-12-01", to: "2026-12-05", days: 5 } }))).toContain("من 01/12 إلى 05/12");
  });
  it("the «landed» step shows only for the whole country and only when the check said it", async () => {
    k.landed = { value: 55 };
    expect(render(await FunnelSection({ window: week }))).toContain("نزل على الشحن");
    expect(render(await FunnelSection({ window: week, market: "JO" }))).not.toContain("نزل على الشحن");
    k.landed = null;
    expect(render(await FunnelSection({ window: week }))).not.toContain("نزل على الشحن");
  });
});

describe("the leak", () => {
  it("draws a bar for each day of the window, ending on its last day", async () => {
    const html = render(await LeakSection({ window: week }));
    expect(k.series).toEqual([{ days: 7, endDay: "2026-12-13" }]);
    expect(html).toContain("آخر 7 أيام");
  });
  it("is capped at thirty bars and says so, never claiming forty-five", async () => {
    const html = render(await LeakSection({ window: { period: "custom", from: "2026-10-01", to: "2026-11-15", days: 45 } }));
    expect(k.series.map((s) => s.days)).toEqual([30]);
    expect(html).toContain("آخر 30 يوم منها");
    expect(html).toContain("من 01/10 إلى 15/11");
  });
  it("a window that ended before yesterday still ends its bars on its own last day", async () => {
    await LeakSection({ window: { period: "custom", from: "2026-11-01", to: "2026-11-05", days: 5 } });
    expect(k.series).toEqual([{ days: 5, endDay: "2026-11-05" }]);
  });
});

describe("where they live now", () => {
  it("the summary shows both, to a role with the operations, for the window of the page", () => {
    const tab = readFileSync("src/components/dashboard/numbers-tab.tsx", "utf8");
    expect(tab).toMatch(/ops \? \(/);
    expect(tab).toContain('can(me.role, "ops.view")');
    expect(tab).toMatch(/<FunnelSection market=\{market\} window=\{win\}/);
    expect(tab).toMatch(/<LeakSection window=/);
  });
  it("the old page does not draw them any more, and says where they went", () => {
    const old = readFileSync("src/app/(app)/numbers/ops/page.tsx", "utf8");
    expect(old).not.toMatch(/<FunnelSection|<LeakSection/);
    expect(old).toContain('pathWithMarket("/numbers", market)');
    // the link itself: a path with the market kept (a query helper was once used as if it took a path)
    expect(pathWithMarket("/numbers", null)).toBe("/numbers");
    expect(pathWithMarket("/numbers", "JO")).toBe("/numbers?market=JO");
  });
});
