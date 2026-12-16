/** D356 · the ad-group cards: an ad set is a card, a campaign is only a filter, the owner's dropdowns cut them, the totals skip what is not known. */
import { describe, expect, it } from "vitest";
import { metaUrlOf, stepBudget, NO_GROUP_FILTERS, asNumberOf, filterGroups, groupFiltersOf, groupVerdictOf, groupsOf, orderGroups, sanitizeCards, totalsOf, DEFAULT_CARDS, type GroupCard } from "@/core/ad-groups";
import type { TableRow } from "@/lib/ads-table";

const m = (o: Record<string, number | null> = {}) => ({ spend: null, pixel: null, orders: null, costPerOrder: null, profit: null, ...o }) as never;
const ad = (id: string, name: string, o: Record<string, unknown> = {}) => ({ id, level: "ad", name, status: "active", market: "SY", product: null, decoded: null, view: {}, tOrder: null, children: [], pages: [], isTest: null, startTime: null, days: null, spendToday: null, spendYesterday: null, adsCount: null, m: m(), prev: m(), breakeven: null, creativeCode: null, codes: null, ...o });
const set = (id: string, name: string, o: Record<string, unknown> = {}, children: unknown[] = []) => ({ ...ad(id, name), level: "adset", pages: ["SP"], startTime: "2026-12-10T08:00:00Z", budget: 20, canScale: true, account: "act_12345", product: { code: "AAA", name: "حرير" }, counts: { impressions: 1000, clicks: 40, orders: 5, confirmed: 4, delivered: 2, conversations: null }, children, ...o });
const campaign = [
  { ...ad("c1", "Page_Hareer_SY_x", { level: "campaign", account: "act_12345" }), product: { code: "AAA", name: "حرير" }, children: [
    set("s1", "AS03 SY", { m: m({ spend: 100, orders: 40, costPerOrder: 2.5, profit: 30 }), breakeven: 4.5 }, [ad("a1", "AAA_V10 SY", { m: m({ spend: 60, orders: 25, costPerOrder: 2.4 }) })]),
    set("s2", "AS04 SY", { status: "paused", budget: 10, m: m({ spend: 50, orders: 10, costPerOrder: 5, profit: -20 }), breakeven: 4.5 }),
    set("s3", "AS05 SY", { m: m(), account: "act_99999" }),
  ] },
] as unknown as TableRow[];
const groups = groupsOf(campaign, { target: 3 });
const ids = (g: readonly GroupCard[]) => g.map((x) => x.id);

describe("a card per ad set", () => {
  it("takes the ad sets of the campaigns; a campaign is not a card; the name carries product · page · AS number · start day", () => {
    expect(ids(groups)).toEqual(["s1", "s2", "s3"]);
    expect(groups[0]!.name).toEqual({ product: "حرير", page: "SP", asNumber: "03", startDay: "2026-12-10" });
    expect(groups[0]!.running).toBe(true);
    expect(groups[1]!.running).toBe(false);
    expect(groups[0]!.videos[0]!.video).toEqual({ product: "AAA", number: 10 });
    expect(asNumberOf("no number here")).toBeNull();
  });
  it("success under the owner's target, fail over his break-even, nothing between or with a missing limit or cost", () => {
    expect(groups.map((g) => g.verdict)).toEqual(["success", "fail", null]);
    expect(groupVerdictOf(3.5, 3, 4.5)).toBeNull();
    expect(groupVerdictOf(2, null, 4.5)).toBeNull();
    expect(groupVerdictOf(9, 3, null)).toBeNull();
    expect(groupVerdictOf(null, 3, 4)).toBeNull();
  });
});

describe("the dropdowns", () => {
  const f = (o: Partial<typeof NO_GROUP_FILTERS>) => ids(filterGroups(groups, { ...NO_GROUP_FILTERS, ...o }, new Set()));
  it("cut by account, state, verdict and campaign; junk in the address is «all»", () => {
    expect(f({})).toEqual(["s1", "s2", "s3"]);
    expect(f({ account: "act_99999" })).toEqual(["s3"]);
    expect(f({ state: "running" })).toEqual(["s1", "s3"]);
    expect(f({ state: "stopped" })).toEqual(["s2"]);
    expect(f({ verdict: "success" })).toEqual(["s1"]);
    expect(f({ verdict: "none" })).toEqual(["s3"]);
    expect(f({ campaign: "c1", country: "SY", product: "AAA" })).toEqual(["s1", "s2", "s3"]);
    expect(groupFiltersOf({ acct: "x", cn: "<>", st: "zzz", vd: "?", camp: "a b" })).toEqual(NO_GROUP_FILTERS);
  });
  it("«hide» takes a card off the page and the filter «مخفي» brings exactly those back", () => {
    const hidden = new Set(["s2"]);
    expect(ids(filterGroups(groups, NO_GROUP_FILTERS, hidden))).toEqual(["s1", "s3"]);
    expect(ids(filterGroups(groups, { ...NO_GROUP_FILTERS, state: "hidden" }, hidden))).toEqual(["s2"]);
  });
  it("pinned first in the order pinned, then running before stopped, then the biggest spend", () => {
    expect(ids(orderGroups(groups, []))).toEqual(["s1", "s3", "s2"]);
    expect(ids(orderGroups(groups, ["s2"]))).toEqual(["s2", "s1", "s3"]);
  });
});

describe("the cards on top", () => {
  it("add up only what is known; the cost is the spend over the orders of the cards that know both; the stopped budget is not counted", () => {
    const t = totalsOf(groups, new Map([["AAA", "حرير"]]));
    expect(t).toMatchObject({ spend: 150, orders: 50, costPerOrder: 3, profit: 10, budget: 40 });
    expect(t.perProduct).toEqual([{ code: "AAA", name: "حرير", spend: 150, orders: 50, cost: 3 }]);
    const none = totalsOf(groups.filter((g) => g.id === "s3"), new Map());
    expect(none).toMatchObject({ spend: null, orders: null, costPerOrder: null, profit: null });
  });
  it("the saved cards are read safely and start as the five of the design", () => {
    expect(sanitizeCards(null)).toEqual([...DEFAULT_CARDS]);
    expect(sanitizeCards(["clicks", "clicks", "nope", "confirmRate", "spend"])).toEqual(["clicks", "spend"]);
    expect(DEFAULT_CARDS).toEqual(["spend", "orders", "costPerOrder", "profit", "perProduct"]);
  });
});

describe("the steps of a raise", () => {
  it("the new budget of «+25%» or «+5$» is worked out before the confirmation, in cents; nothing without a budget or a number", () => {
    expect(stepBudget(20, "pct", 25)).toBe(25);
    expect(stepBudget(20, "usd", 5)).toBe(25);
    expect(stepBudget(33.33, "pct", 10)).toBe(36.66);
    expect(stepBudget(null, "pct", 10)).toBeNull();
    expect(stepBudget(20, "pct", 0)).toBeNull();
    expect(stepBudget(20, "usd", Number.NaN)).toBeNull();
    // the preview is never a number the server would refuse: more than double, or over the top
    expect(stepBudget(20, "pct", 100)).toBe(40);
    expect(stepBudget(20, "pct", 101)).toBeNull();
    expect(stepBudget(60_000, "usd", 50_000)).toBeNull();
  });
  it("the Meta address is built only from numeric ids", () => {
    expect(metaUrlOf("act_12345", "9988776655")).toBe("https://adsmanager.facebook.com/adsmanager/manage/adsets?act=12345&selected_adset_ids=9988776655");
    expect(metaUrlOf("act_x", "9988776655")).toBeNull();
    expect(metaUrlOf(null, "9988776655")).toBeNull();
  });
});
