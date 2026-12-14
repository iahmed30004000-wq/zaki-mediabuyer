/**
 * Step 10-D part 2: the old «التأكيد والشحن» page is only an address now. Its shipping section (and the couriers) live under «الخلاصة» and take the control's days; the operations jobs are in «المهام» and the standing orders in «القواعد»; the address sends on
 * to the summary and keeps the market. Nothing was deleted without a new home. Synthetic numbers only.
 */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const k = vi.hoisted(() => ({ gates: [] as unknown[], windows: [] as unknown[], metrics: [] as string[], redirected: [] as string[], market: null as string | null }));
const product = { code: "AAA01", name: "P-one", key: "AAA01", hasData: true, market: null, current: { shippedOrders: 40, outForDelivery: 7, stuck: 3, returned: 2 } };
vi.mock("@/lib/compare-view", () => ({ loadWindowNumbers: vi.fn(async (w: unknown) => { k.windows.push(w); return { demo: false, deliveredNoShipDate: 0, products: [product], totals: { current: { shippedOrders: 40, shippedPieces: 80 } } }; }) }));
vi.mock("@/server/ops", () => ({ latestMetric: vi.fn(async (_j: string, key: string) => { k.metrics.push(key); return { value: 5 }; }), metricSeries: vi.fn(async () => []) }));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ currentCaller: vi.fn(async () => null), requirePage: vi.fn(async (c: unknown) => { k.gates.push(c); }) }));
vi.mock("@/lib/source-facts", () => ({ loadSourceFacts: vi.fn(async () => ({})) }));
vi.mock("@/server/country", () => ({ selectedMarket: vi.fn(async () => k.market) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { k.redirected.push(to); throw new Error("NEXT_REDIRECT"); }, useRouter: () => ({ refresh: () => undefined, replace: () => undefined }), usePathname: () => "/numbers", useSearchParams: () => new URLSearchParams() }));

import { ShippingPage } from "@/components/ops/ops-sections";
import NumbersOpsPage from "@/app/(app)/numbers/ops/page";

const week = { period: "7", from: "2026-12-07", to: "2026-12-13", days: 7 };

beforeEach(() => {
  k.gates = [];
  k.windows = [];
  k.metrics = [];
  k.redirected = [];
  k.market = null;
});

describe("the shipping section", () => {
  it("reads the days the control chose, says which, and keeps the check's three figures for the whole country", async () => {
    const html = render(await ShippingPage({ window: week }));
    expect(k.windows).toEqual([week]);
    expect(html).toContain("آخر 7 أيام");
    expect(html).toContain("عالق");
    expect(html).toContain("مرتجع");
    expect(k.metrics.sort()).toEqual(["not_landed", "postponed", "ready"]);
    k.metrics = [];
    await ShippingPage({ window: week, market: "JO" });
    expect(k.metrics).toEqual([]); // the check carries no market: not shown beside one
  });
  it("«اليوم لهلق» says so", async () => {
    expect(render(await ShippingPage({ window: { period: "0", from: "2026-12-14", to: "2026-12-14", days: 1 } }))).toContain("اليوم لهلق");
  });
});

describe("the old address", () => {
  it("sends on to the summary, keeping the market", async () => {
    await expect(NumbersOpsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
    k.market = "JO";
    await expect(NumbersOpsPage({ searchParams: Promise.resolve({ market: "JO" }) })).rejects.toThrow("NEXT_REDIRECT");
    expect(k.redirected).toEqual(["/numbers", "/numbers?market=JO"]);
    expect(k.gates).toEqual(["ops.view", "ops.view"]); // the gate stays: the address is not open to anyone
  });
  it("and every section it had has a home with a test", () => {
    const tab = readFileSync("src/components/dashboard/numbers-tab.tsx", "utf8");
    for (const s of ["<FunnelSection", "<LeakSection", "<ShippingPage", "<CouriersSection"]) expect(tab, s).toContain(s);
    expect(tab).toContain('href="/tasks/all"'); // the operations jobs
    expect(tab).toContain('href="/rules"'); // the standing orders (their list is on that page)
    expect(readFileSync("src/app/(app)/rules/page.tsx", "utf8")).toContain("OrdersSection");
    expect(readFileSync("src/app/(app)/numbers/team/page.tsx", "utf8")).toContain("TeamPage"); // the team and the reasons
  });
});

describe("the links to where the jobs and the orders live", () => {
  it("show only for a role that can open the target (a viewer has no «المهام»; only the owner and the manager have «القواعد»)", async () => {
    const { canOpenPath } = await import("@/core/roles");
    expect(canOpenPath("OWNER", "/tasks/all") && canOpenPath("OWNER", "/rules")).toBe(true);
    expect(canOpenPath("VIEWER", "/tasks/all")).toBe(false);
    expect(canOpenPath("TEAM_LEAD", "/rules")).toBe(false);
    expect(readFileSync("src/components/dashboard/numbers-tab.tsx", "utf8")).toMatch(/canOpen\("\/tasks\/all"\) \|\| canOpen\("\/rules"\)/);
  });
});
