/**
 * T11 · D181, PR 4: goals and counters follow their country. A goal's scope can be `country:XX`; a goal of two countries is refused; a product's goal takes its product's market; a country's goal reads THAT market's numbers (a market the numbers do
 * not know is «—», never every market); a counter is one number for one country, so another country's (or «عام») goal counting the same key is refused; the list follows the header's country; old goals are not touched.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, asked: [] as { market?: string | null }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/auth", () => ({ currentCaller: async () => null }));
vi.mock("@/lib/numbers-view", () => ({
  loadNumbers: async (q: { market?: string | null }) => {
    h.asked.push({ market: q.market ?? null });
    return { demo: false, totals: { current: { ordersIn: q.market === "SY" ? 40 : q.market === "JO" ? 7 : 100 } }, products: [] };
  },
}));

import { GOAL_SCOPE_SENTENCE, counterClash, placementOf, placementOfGoal } from "@/core/country-scope";
import { PushGoalsInput } from "@/core/lego-push";
import { pushGoals } from "@/server/lego-push";
import { GoalBody, GoalRefused, counterKeys, countUnplacedGoals, createGoal, listGoals, reachedFor, updateGoal } from "@/server/goals";

const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-12-03T10:00:00.000Z");
const goal = (key: string, scope: string, counts = "ordersIn") => h.db.goal.create({ data: { key, name: key, counts, target: 100, period: "week", scope, ifBehind: "notify", enabled: true, order: 0 } });
const body = (over: Record<string, unknown> = {}) => ({ name: "هدف", counts: "ordersIn", target: 50, period: "week" as const, ...over });

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.asked.length = 0;
  await h.db.workflow.create({ data: { key: "task-sy", name: "م", domain: "ads", kind: "recurring", countries: ["SY"], graph: { nodes: [], edges: [] } } });
  await h.db.productEconomics.create({ data: { productCode: "prod-jo", market: "JO" } });
});

describe("a goal is for one country, «عام», or one product / task", () => {
  it("the scope: a country is allowed, two are refused with the sentence", () => {
    expect(GoalBody.safeParse(body({ scope: "country:SY" })).success).toBe(true);
    expect(GoalBody.safeParse(body({ scope: "all" })).success).toBe(true);
    for (const scope of ["country:SY,JO", "country:SY+JO", "SY,JO"]) {
      const r = GoalBody.safeParse(body({ scope }));
      expect(r.success).toBe(false);
      expect(JSON.stringify(r.error?.issues)).toContain("هدفين");
    }
    expect(PushGoalsInput.safeParse({ goals: [{ key: "g-two", name: "هدف", counts: "ordersIn", target: 5, period: "week", scope: "country:SY,JO" }] }).success).toBe(false);
    expect(GOAL_SCOPE_SENTENCE).toContain("بلد واحد");
  });
  it("where it belongs: «عام», a country, a product's market, a task's country; an unknown key is not placed", () => {
    const ctx = { tasks: new Map([["task-sy", placementOf(["SY"])]]), productMarkets: new Map<string, string | null>([["prod-jo", "JO"], ["prod-x", null]]) };
    expect(placementOfGoal("all", ctx)).toEqual({ kind: "general" });
    expect(placementOfGoal("country:SY", ctx)).toEqual({ kind: "country", key: "SY" });
    expect(placementOfGoal("prod-jo", ctx)).toEqual({ kind: "country", key: "JO" });
    expect(placementOfGoal("task-sy", ctx)).toEqual({ kind: "country", key: "SY" });
    expect(placementOfGoal("prod-x", ctx).kind).toBe("unset");
    expect(placementOfGoal("nobody", ctx).kind).toBe("unset");
  });
});

describe("the list follows the country", () => {
  beforeEach(async () => {
    await goal("g-all", "all");
    await goal("g-sy", "country:SY");
    await goal("g-jo", "country:JO");
    await goal("g-prod", "prod-jo");
    await goal("g-task", "task-sy");
    await goal("g-old", "old-product");
  });
  const keys = async (o: object) => (await listGoals({ now: NOW, money: true, includeOff: true, ...o })).map((g) => g.key).sort();
  it("a country sees its own (and its products' and tasks'), «عام» only `all`, the rest is not placed", async () => {
    expect(await keys({ country: "SY" })).toEqual(["g-sy", "g-task"]);
    expect(await keys({ country: "JO" })).toEqual(["g-jo", "g-prod"]);
    expect(await keys({ country: "all" })).toEqual(["g-all"]);
    expect(await keys({ unplaced: true })).toEqual(["g-old"]);
    expect(await keys({})).toHaveLength(6);
    expect(await countUnplacedGoals()).toBe(1);
  });
  it("an old goal is not touched by any of it", async () => {
    await keys({ country: "SY" });
    expect(h.db.goal.rows.find((g: any) => g.key === "g-old")).toMatchObject({ scope: "old-product", counts: "ordersIn" });
  });
});

describe("a country's goal reads that market's numbers", () => {
  it("SY reads SY's, JO reads JO's, «عام» reads every market, and a country the numbers have no market for is «—»", async () => {
    const r = await reachedFor([{ counts: "ordersIn", period: "week", scope: "country:SY" }, { counts: "ordersIn", period: "week", scope: "country:JO" }, { counts: "ordersIn", period: "week", scope: "all" }, { counts: "ordersIn", period: "week", scope: "country:AE" }], NOW);
    expect(r).toEqual([40, 7, 100, null]);
    expect(h.asked.map((a) => a.market).sort()).toEqual([null, "JO", "SY"].sort());
  });
});

describe("a counter is one number for one country", () => {
  it("the check: another country's or «عام» goal on the same key refuses; the same country, a site number, or a goal not placed does not", () => {
    const sy = { kind: "country", key: "SY" } as const;
    const jo = { kind: "country", key: "JO" } as const;
    const others = [{ counts: "likes", key: "g1", placement: sy }];
    expect(counterClash(jo, others, "likes")).toContain("كل بلد إله عدّاد لحاله");
    expect(counterClash({ kind: "general" }, others, "likes")).not.toBeNull();
    expect(counterClash(sy, others, "likes")).toBeNull();
    expect(counterClash(jo, others, "comments")).toBeNull();
    expect(counterClash(jo, others, "likes", "g1")).toBeNull();
    expect(counterClash({ kind: "unset", why: "empty" }, others, "likes")).toBeNull();
    expect(counterClash(jo, [{ counts: "likes", key: "g9", placement: { kind: "unset", why: "empty" } }], "likes")).toBeNull();
  });
  it("making, changing and pushing a goal on a counter another country counts is refused with the sentence", async () => {
    await h.db.counterDay.create({ data: { key: "likes", day: new Date("2026-12-02T00:00:00Z"), value: 5 } });
    await createGoal(GoalBody.parse(body({ name: "لايكات سوريا", counts: "likes", scope: "country:SY" })), owner);
    await expect(createGoal(GoalBody.parse(body({ name: "لايكات الأردن", counts: "likes", scope: "country:JO" })), owner)).rejects.toThrow(GoalRefused);
    await expect(createGoal(GoalBody.parse(body({ name: "لايكات عامة", counts: "likes" })), owner)).rejects.toThrow(/عدّاد لحاله/);
    // a second goal of the SAME country on the same counter is fine
    await createGoal(GoalBody.parse(body({ name: "لايكات سوريا شهري", counts: "likes", scope: "country:SY", period: "month" })), owner);
    const other = await createGoal(GoalBody.parse(body({ name: "أي شي", counts: "ordersIn", scope: "country:JO" })), owner);
    await expect(updateGoal(other.key, { counts: "likes" }, owner)).rejects.toThrow(GoalRefused);
    const r = await pushGoals(PushGoalsInput.parse({ goals: [{ key: "g-push", name: "هدف", counts: "likes", target: 5, period: "week", scope: "country:JO" }] }), { type: "agent", id: "mcp:Claude" });
    expect(r.items?.[0] ?? (r as any).goals?.[0]).toMatchObject({ ok: false });
    expect(h.db.goal.rows.find((g: any) => g.key === "g-push")).toBeUndefined();
  });
  it("the counters offered under a country leave out the ones another country already counts", async () => {
    for (const k of ["likes", "follows", "free"]) await h.db.counterDay.create({ data: { key: k, day: new Date("2026-12-02T00:00:00Z"), value: 1 } });
    await goal("g-l", "country:SY", "likes");
    await goal("g-f", "all", "follows");
    expect(await counterKeys({ country: "SY" })).toEqual(["free", "likes"]);
    expect(await counterKeys({ country: "JO" })).toEqual(["free"]);
    expect(await counterKeys({ country: "all" })).toEqual(["follows", "free"]);
    expect(await counterKeys()).toEqual(["follows", "free", "likes"]);
  });
});
