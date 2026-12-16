/** B7b · the group rules on real numbers, read only: the facts of a group, the plan, the door. Nothing is proposed or written. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RULES } from "@/core/rules-v2";
import { costOfWindow, daysSince, groupFactsOf, preRaiseOf, windowOf, type PastChange } from "@/core/group-facts";
import { decideGroup, type GroupParams } from "@/core/group-rules";
import type { CostParams, DayFact } from "@/core/rulebook";

const OMS: CostParams = { basis: "oms", fee: 0, factor: 1.16 };
const PIXEL: CostParams = { basis: "pixel", fee: 0, factor: 1.16 };
const day = (date: string, spend: number, orders: number, purchases = 0): DayFact => ({ date, spend, orders, purchases });
const D = (n: number) => new Date(`2026-12-${String(n).padStart(2, "0")}T12:00:00Z`);

describe("the window", () => {
  const days = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"].map((d) => day(d, 10, 2));
  it("the newest N full days, the start day dropped when asked, whatever the order they came in", () => {
    expect(windowOf(days, null, 3, true).map((d) => d.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(windowOf([...days].reverse(), "2026-12-10", 3, true).map((d) => d.date)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(windowOf(days, "2026-12-10", 3, false).map((d) => d.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(windowOf(days, null, 0, true)).toHaveLength(1);
  });
});

describe("the day of a change is not judged", () => {
  it("the days up to and including the day of the last change are left out, so old and new budget never mix", () => {
    const days = ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"].map((d) => day(d, 10, 2));
    expect(windowOf(days, null, 3, true, "2026-12-10").map((d) => d.date)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(windowOf(days, null, 3, true, null).map((d) => d.date)).toEqual(["2026-12-10", "2026-12-11", "2026-12-12"]);
  });
  it("the facts take it from the history", () => {
    const days = ["2026-12-10", "2026-12-11", "2026-12-12"].map((d, i) => day(d, i === 0 ? 100 : 10, 10));
    const f = groupFactsOf({ days, startDay: null, windowDays: 3, ignoreFirstDay: false, p: OMS, budget: 100, changes: [{ at: D(10), op: "set_budget", before: 80, after: 100 }], startedAt: D(1), now: D(14) });
    expect(f.costPerOrder).toBe(1); // 20 spent over 20 orders: the 100 of the day of the change is not in it
  });
});

describe("the real cost over the window", () => {
  it("is the ratio of the sums, never an average of days", () => {
    const w = [day("a", 10, 1), day("b", 30, 3)];
    expect(costOfWindow(w, OMS)).toMatchObject({ costPerOrder: 10, orders: 4 });
    expect(costOfWindow([day("a", 10, 1), day("b", 90, 1)], OMS).costPerOrder).toBe(50);
  });
  it("the OMS number carries the card's fee; the pixel's number is purchases × the owner's factor", () => {
    expect(costOfWindow([day("a", 100, 10)], { ...OMS, fee: 0.1 }).costPerOrder).toBeCloseTo(11, 9);
    expect(costOfWindow([day("a", 100, 0, 20)], PIXEL).costPerOrder).toBeCloseTo((100 / 20) * 1.16, 9);
  });
  it("no order or no spend: the cost is unknown, never zero", () => {
    expect(costOfWindow([day("a", 10, 0)], OMS)).toMatchObject({ costPerOrder: null, orders: 0, spendUsd: 10 });
    expect(costOfWindow([day("a", 0, 5)], OMS).costPerOrder).toBeNull();
    expect(costOfWindow([], OMS)).toMatchObject({ costPerOrder: null, spendUsd: null });
  });
});

describe("the history of the group", () => {
  const ch = (at: Date, op: string, before?: number, after?: number, revert = false): PastChange => ({ at, op, before, after, revert, raise: after !== undefined && before !== undefined && after > before && !revert });
  it("days since the last change, else since it started; unknown stays unknown", () => {
    // FULL days: the day of the change itself holds hours before and after it, so it is not counted
    expect(daysSince([], D(10), D(16))).toBe(5);
    expect(daysSince([ch(D(10), "set_budget", 100, 125), ch(D(14), "pause")], D(1), D(16))).toBe(1);
    expect(daysSince([ch(D(15), "set_budget", 100, 125)], D(1), D(16))).toBe(0);
    expect(daysSince([ch(D(16), "set_budget", 100, 125)], D(1), D(16))).toBe(0);
    expect(daysSince([], null, D(16))).toBeNull();
  });
  it("«raised» only while the newest budget change was a raise and the budget is still above what it was", () => {
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125)], 125)).toBe(100);
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125), ch(D(13), "set_budget", 125, 156.25)], 156.25)).toBe(125);
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125), ch(D(13), "set_budget", 125, 100, true)], 100)).toBeNull();
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125), ch(D(13), "set_budget", 125, 90)], 90)).toBeNull();
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125)], 100)).toBeNull(); // cut by hand since
    expect(preRaiseOf([ch(D(10), "set_budget", 100, 125)], null)).toBeNull();
    expect(preRaiseOf([ch(D(10), "pause"), ch(D(11), "resume")], 100)).toBeNull();
    // a budget someone raised by hand is not «the last raise»: there is nothing to take back
    expect(preRaiseOf([{ at: D(10), op: "set_budget", before: 100, after: 125 }], 125)).toBeNull();
    expect(preRaiseOf([ch(D(10), "set_budget", 80, 100), { at: D(12), op: "set_budget", before: 100, after: 140 }], 140)).toBe(80);
    expect(preRaiseOf([], 100)).toBeNull();
  });
});

describe("the owner's story, from daily numbers to a decision", () => {
  const P: GroupParams = { enabled: true, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 };
  const run = (perDayCost: number, budget: number, changes: PastChange[], now: Date, started: Date) => {
    const days = ["2026-12-10", "2026-12-11", "2026-12-12"].map((d) => day(d, perDayCost * 10, 10));
    return decideGroup(groupFactsOf({ days, startDay: "2026-12-01", windowDays: 3, ignoreFirstDay: true, p: OMS, budget, changes, startedAt: started, now }), P);
  };
  it("2.4 → raise; 2.8 on the raised → raise again; 3.5 → back to the budget before the last raise; then 4 → hold", () => {
    expect(run(2.4, 100, [], D(14), D(1))).toMatchObject({ action: "raise", to: 125 });
    expect(run(2.8, 125, [{ at: D(10), op: "set_budget", before: 100, after: 125, raise: true }], D(14), D(1))).toMatchObject({ action: "raise", to: 156.25 });
    expect(run(3.5, 156.25, [{ at: D(10), op: "set_budget", before: 100, after: 125, raise: true }, { at: D(10), op: "set_budget", before: 125, after: 156.25, raise: true }], D(14), D(1))).toMatchObject({ action: "revert", to: 125 });
    expect(run(4, 125, [{ at: D(10), op: "set_budget", before: 125, after: 125 }, { at: D(10), op: "set_budget", before: 156.25, after: 125, revert: true }], D(14), D(1)).action).toBe("hold");
  });
  it("a group changed yesterday waits for its window", () => {
    expect(run(2.4, 100, [{ at: D(13), op: "set_budget", before: 80, after: 100 }], D(14), D(1))).toMatchObject({ action: "wait" });
  });
});

// ───────── the plan, with the database mocked ─────────
const s = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  accounts: [] as unknown[],
  insights: [] as unknown[],
  orders: [] as unknown[],
  history: [] as unknown[],
  metaAt: new Date("2026-12-16T11:30:00Z") as Date | null,
  omsAt: new Date("2026-12-16T11:30:00Z") as Date | null,
  owner: true,
  demo: false,
  hold: false,
  release: (() => undefined) as () => void,
}));
vi.mock("@/server/db", () => ({
  db: {
    adAccount: { findMany: async () => s.accounts },
    insightDaily: { findMany: async () => s.insights },
    attributedOrder: { findMany: async () => s.orders },
    changeItem: { findMany: async () => s.history },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => s.settings[k] ?? null }));
const rulesOut = vi.hoisted(() => ({ numberBasis: "mixed" as string }));
vi.mock("@/server/rules", async () => {
  const { DEFAULT_RULES: base } = await import("@/core/rules-v2");
  return { getRules: async () => ({ rules: { ...base, numberBasis: rulesOut.numberBasis } }) };
});
vi.mock("@/server/country-rules", () => ({ loadCountryOverrides: async () => ({}) }));
vi.mock("@/server/money", () => ({ loadRates: async () => new Map([["USD", { perUsd: 1, source: "base" }]]) }));
vi.mock("@/jobs/runner", () => ({
  lastSuccess: async (job: string) => {
    if (s.hold) await new Promise<void>((go) => (s.release = go));
    return job === "meta.sync" ? s.metaAt : s.omsAt;
  },
}));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: s.demo };
  },
}));

import { planGroups } from "@/server/group-plan";
import { POST } from "@/app/api/groups/try/route";

const NOW = new Date("2026-12-16T12:00:00Z");
const set = (o: Record<string, unknown> = {}) => ({ metaId: "S1", name: "مجموعة 1", status: "ACTIVE", dailyBudget: 100, startTime: new Date("2026-12-01T00:00:00Z"), createdAt: new Date("2026-12-01T00:00:00Z"), ads: [{ metaId: "AD1" }], ...o });
const account = (o: Record<string, unknown> = {}, camp: Record<string, unknown> = {}, adset: Record<string, unknown> = {}) => ({
  metaId: "ACC", currency: "USD", market: "SY",
  campaigns: [{ metaId: "C1", name: "KAMA_SY_SALES", status: "ACTIVE", objective: "OUTCOME_SALES", parsedObjective: null, parsedMarket: null, productCode: "KAMA", startTime: null, adsets: [set(adset)], ...camp }],
  ...o,
});
const insight = (date: string, spend: number, purchases = 0) => ({ objectId: "AD1", date: new Date(`${date}T00:00:00Z`), spend, purchases, currency: "USD", source: "meta" });
const order = (date: string) => ({ adId: "AD1", createdAtOms: new Date(`${date}T10:00:00Z`) });
const three = (spendPerDay: number, ordersPerDay: number) => {
  const dates = ["2026-12-13", "2026-12-14", "2026-12-15"];
  s.insights = dates.map((d) => insight(d, spendPerDay));
  s.orders = dates.flatMap((d) => Array.from({ length: ordersPerDay }, () => order(d)));
};

beforeEach(() => {
  Object.assign(s, { settings: { "group.rules": { countries: { SY: { enabled: true } } } }, accounts: [account()], insights: [], orders: [], history: [], metaAt: new Date("2026-12-16T11:30:00Z"), omsAt: new Date("2026-12-16T11:30:00Z"), owner: true, demo: false, hold: false });
  three(24, 10);
});

describe("planGroups", () => {
  it("with every country off it says so and reads nothing else", async () => {
    s.settings = {};
    const p = await planGroups(NOW);
    expect(p.gate).toMatch(/مطفية/);
    expect(p.rows).toEqual([]);
  });
  it("stale data: nothing is judged", async () => {
    s.omsAt = new Date("2026-12-14T00:00:00Z");
    expect((await planGroups(NOW)).gate).toMatch(/متأخرة|ما بنقرر|البيانات/);
    s.omsAt = null;
    expect((await planGroups(NOW)).rows).toEqual([]);
  });
  it("an enabled country: a group at 2.4$ a real order is a raise by 25% of its budget", async () => {
    const p = await planGroups(NOW);
    expect(p.gate).toBeNull();
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ adSetId: "S1", country: "SY", productCode: "KAMA", decision: { action: "raise", from: 100, to: 125 } });
    expect(p.rows[0]!.facts.costPerOrder).toBeCloseTo(2.4, 9);
  });
  it("a country that is not switched on is counted, not judged", async () => {
    s.accounts = [account({ market: "JO" })];
    const p = await planGroups(NOW);
    expect(p.rows).toEqual([]);
    expect(p.off).toBe(1);
  });
  it("a bracket per number: 3.5 holds, 4.5 stops and says a new group takes its place", async () => {
    three(35, 10);
    expect((await planGroups(NOW)).rows[0]!.decision.action).toBe("hold");
    three(45, 10);
    const d = (await planGroups(NOW)).rows[0]!.decision;
    expect(d).toMatchObject({ action: "stop_replace", replacement: { budget: 100, startsPaused: true } });
  });
  it("a raised group that went over the revert limit goes back to the budget it had", async () => {
    three(35, 10);
    s.accounts = [account({}, {}, { dailyBudget: 125 })];
    s.history = [{ objectId: "S1", op: "set_budget", before: { dailyBudget: 100 }, after: { dailyBudget: 125 }, createdAt: new Date("2026-12-10T00:00:00Z"), changeSet: { executedAt: new Date("2026-12-10T00:00:00Z"), sourceRef: "scale", kind: "raise_step" } }];
    expect((await planGroups(NOW)).rows[0]!.decision).toMatchObject({ action: "revert", from: 125, to: 100 });
  });
  it("a group that changed a day ago waits", async () => {
    s.history = [{ objectId: "S1", op: "set_budget", before: { dailyBudget: 80 }, after: { dailyBudget: 100 }, createdAt: new Date("2026-12-15T09:00:00Z"), changeSet: { executedAt: new Date("2026-12-15T09:00:00Z"), sourceRef: "scale", kind: "raise_step" } }];
    expect((await planGroups(NOW)).rows[0]!.decision.action).toBe("wait");
  });
  it("held, never judged: an account not in dollars, a message campaign, a campaign that is not for sales, spend with no rate", async () => {
    s.accounts = [account({ currency: "SYP" })];
    expect((await planGroups(NOW)).held[0]!.why).toMatch(/SYP/);
    s.accounts = [account({}, { name: "KAMA_SY_MSG", parsedObjective: "MSG" })];
    const msg = await planGroups(NOW);
    expect(msg.rows).toEqual([]);
    expect(msg.held[0]!.why).toMatch(/رسائل/);
    s.accounts = [account({}, { objective: "OUTCOME_LEADS" })];
    expect((await planGroups(NOW)).rows).toEqual([]);
    s.insights = [{ ...insight("2026-12-14", 10), currency: "EGP" }];
    s.accounts = [account()];
    const norate = await planGroups(NOW);
    expect(norate.rows).toEqual([]);
    expect(norate.held.length).toBe(1);
  });
  it("no sales signal at all: nothing is judged (never «stop» on a guess)", async () => {
    s.insights = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => insight(d, 50));
    s.orders = [];
    const p = await planGroups(NOW);
    expect(p.rows).toEqual([]);
    expect(p.held[0]!.why).toMatch(/ما في أي رقم مبيعات/);
  });
  it("a pixel's purchases are a signal under the default basis (the cost is purchases × the owner's factor)", async () => {
    s.insights = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => insight(d, 20, 10));
    s.orders = [];
    const p = await planGroups(NOW);
    expect(p.rows[0]!.facts.costPerOrder).toBeCloseTo(2 * 1.16, 9);
  });
  it("the OMS-only country with no ad named by the OMS is held", async () => {
    s.insights = ["2026-12-13", "2026-12-14", "2026-12-15"].map((d) => insight(d, 20, 10));
    s.orders = [];
    rulesOut.numberBasis = "oms";
    const p = await planGroups(NOW);
    rulesOut.numberBasis = "mixed";
    expect(p.rows).toEqual([]);
    expect(p.held[0]!.why).toMatch(/OMS/);
  });
  it("a country that is off says nothing about its message or non-sales campaigns", async () => {
    s.accounts = [account({ market: "JO" }, { parsedObjective: "MSG", name: "X_MSG" })];
    const p = await planGroups(NOW);
    expect(p.held).toEqual([]);
    expect(p.off).toBe(1);
  });
  it("a paused group or campaign is not judged", async () => {
    s.accounts = [account({}, {}, { status: "PAUSED" })];
    expect((await planGroups(NOW)).rows).toEqual([]);
    s.accounts = [account({}, { status: "PAUSED" })];
    expect((await planGroups(NOW)).rows).toEqual([]);
  });
  it("the plan only reads: the mocked database has no writer, and the file imports none", async () => {
    const { readFileSync } = await import("node:fs");
    // the code without its comments and strings of prose: what is imported and called
    const src = readFileSync("src/server/group-plan.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(src).not.toMatch(/\.(create|update|upsert|delete|createMany|updateMany|deleteMany)\(/);
    expect(src).not.toMatch(/from "\.\/changes"|from "\.\/pause-request"|from "\.\/notify|propose\(|fetch\(/);
  });
});

describe("POST /api/groups/try", () => {
  // the door reads the clock itself: the data is «fresh» only relative to the day of the test, whatever day it is run on
  beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));
  afterEach(() => void vi.useRealTimers());
  it("owner only, demo refused", async () => {
    s.owner = false;
    expect((await POST()).status).toBe(403);
    s.owner = true;
    s.demo = true;
    expect((await POST()).status).toBe(409);
  });
  it("answers the plan", async () => {
    const r = await POST();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, gate: null, total: 1, counts: { raise: 1 }, rows: [{ adSetId: "S1", decision: { action: "raise" } }] });
  });
  it("one at a time", async () => {
    s.hold = true;
    const first = POST();
    await new Promise((r) => setTimeout(r, 5));
    expect((await POST()).status).toBe(429);
    s.hold = false;
    s.release();
    expect((await first).status).toBe(200);
  });
});
