/**
 * LEGO · L8 — the goals on the server: made and refused, read with the numbers the site counted (or a counter an agent pushed), hidden when they are money and the viewer may not see money,
 * the plan that only becomes a task when the owner says yes, and the hourly pass that tells him once a day.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>,
  audits: [] as string[],
  role: "OWNER",
  notices: new Map<string, { title: string; body?: string }>(),
  runs: [] as string[],
  drafts: [] as unknown[],
  totals: { ordersIn: 100 as number | null, expectedProfit: 50 as number | null, spend: 200 as number | null },
}));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async (_a: unknown, action: string) => void h.audits.push(action) }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {}, currentCaller: async () => ({ id: "u1", role: h.role, demo: false }) }));
vi.mock("@/server/notify", () => ({
  createNotification: async (i: { key?: string; title: string; body?: string }) => {
    if (i.key && h.notices.has(i.key)) return { created: false, id: "n" };
    if (i.key) h.notices.set(i.key, { title: i.title, body: i.body });
    return { created: true, id: "n" };
  },
}));
vi.mock("@/server/handoffs", () => ({ requestRun: async (key: string) => (h.runs.push(key), { created: true }) }));
vi.mock("@/server/jobs-create", () => ({ createJobFromDraft: async (d: unknown) => (h.drafts.push(d), { kind: "job", key: "catch-up", href: "/tasks/catch-up" }) }));
vi.mock("@/lib/numbers-view", () => ({
  loadNumbers: async () => ({ demo: false, totals: { current: h.totals }, products: [{ code: "P1", current: { ordersIn: 7 } }] }),
}));

import { GoalRefused, acceptPlan, createGoal, deleteGoal, evaluateGoals, listGoals, updateGoal } from "@/server/goals";

const OWNER = { type: "user", id: "u1" } as const;
// Wednesday 2026-12-02, 12:00 on the Amman clock (UTC+3): three and a half days into a Sunday-first week
const NOW = new Date("2026-12-02T09:00:00Z");

beforeEach(async () => {
  h.audits.length = 0;
  h.notices.clear();
  h.runs.length = 0;
  h.drafts.length = 0;
  h.role = "OWNER";
  h.totals = { ordersIn: 100, expectedProfit: 50, spend: 200 };
  for (const t of ["goal", "counterDay", "workflow"] as const) await (h.db[t] as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({});
});

describe("making a goal", () => {
  it("is made, listed, changed and archived — each with an audit row", async () => {
    const { key } = await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    expect((await listGoals({ now: NOW }))[0]).toMatchObject({ key, name: "طلبات", target: 700 });
    expect(await updateGoal(key, { target: 900 }, OWNER)).toBe(true);
    expect((await listGoals({ now: NOW }))[0]!.target).toBe(900);
    expect(await deleteGoal(key, OWNER)).toBe(true);
    expect(await listGoals({ now: NOW })).toEqual([]);
    expect(h.audits).toEqual(["goal.create", "goal.update", "goal.delete"]);
  });
  it("is refused when it is not sound, or counts a counter nobody pushed, or names a task that is not there", async () => {
    await expect(createGoal({ name: "x", counts: "ordersIn", target: 0 as never, period: "week" }, OWNER)).rejects.toBeInstanceOf(GoalRefused);
    await expect(createGoal({ name: "لايك", counts: "likes", target: 5000, period: "week" }, OWNER)).rejects.toThrow(/العدّاد/);
    await expect(createGoal({ name: "x", counts: "ordersIn", target: 5, period: "week", ifBehind: "task", ifBehindTask: "nope-task" }, OWNER)).rejects.toThrow(/المهمة/);
  });
  it("a customer's data in the name is refused", async () => {
    await expect(createGoal({ name: "كلّم 0791234567", counts: "ordersIn", target: 5, period: "week" }, OWNER)).rejects.toBeInstanceOf(GoalRefused);
  });
});

describe("reading goals", () => {
  it("a site number comes from the site's totals, a product-scoped one from the product", async () => {
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    const g = (await listGoals({ now: NOW }))[0]!;
    expect(g.reading.reached).toBe(100);
    expect(g.reading.state).toBe("behind"); // 100 of an expected 350
    expect(g.plan?.steps.length).toBe(3);
    expect(g.source).toBe("site");
  });
  it("a counter adds up its days inside the period only; no days is «—», not zero", async () => {
    await h.db.counterDay.create({ data: { key: "likes", day: new Date("2026-11-28T00:00:00Z"), value: 999 } }); // last week
    await h.db.counterDay.create({ data: { key: "likes", day: new Date("2026-11-30T00:00:00Z"), value: 1000 } });
    await h.db.counterDay.create({ data: { key: "likes", day: new Date("2026-12-01T00:00:00Z"), value: 800 } });
    await createGoal({ name: "لايك", counts: "likes", target: 5000, period: "week", unit: "لايك" }, OWNER);
    const g = (await listGoals({ now: NOW }))[0]!;
    expect(g.reading.reached).toBe(1800);
    expect(g.source).toBe("counter");
    await h.db.counterDay.deleteMany({});
    expect((await listGoals({ now: NOW }))[0]!.reading.reached).toBeNull();
    expect((await listGoals({ now: NOW }))[0]!.reading.state).toBe("unknown");
  });
  it("a number the site does not know is «—»", async () => {
    h.totals = { ordersIn: null, expectedProfit: null, spend: null };
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    expect((await listGoals({ now: NOW }))[0]!.reading.reached).toBeNull();
  });
  it("a goal counted in money is not shown to a role without money.view", async () => {
    await createGoal({ name: "ربح", counts: "expectedProfit", target: 500, period: "week" }, OWNER);
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    h.role = "MEMBER";
    expect((await listGoals({ now: NOW })).map((g) => g.name)).toEqual(["طلبات"]);
    h.role = "OWNER";
    expect((await listGoals({ now: NOW })).length).toBe(2);
  });
});

describe("the plan and the hourly pass", () => {
  it("nothing becomes a task until the owner accepts; then a task made of pieces that watches until the week ends", async () => {
    const { key } = await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    expect(h.drafts.length).toBe(0);
    expect(await acceptPlan(key, OWNER, NOW)).toEqual({ href: "/tasks/catch-up" });
    const d = h.drafts[0] as { when: { kind: string; until: string }; steps: { piece: string }[]; assigneeKey: string };
    expect(d.when.kind).toBe("window");
    expect(new Date(d.when.until).toISOString()).toBe("2026-12-05T20:59:00.000Z"); // Saturday 23:59 Amman
    expect(d.steps.map((s) => s.piece)).toEqual(["calc", "compare", "notify"]);
    expect(h.audits).toContain("goal.plan_accept");
  });
  it("no time left for a plan is refused", async () => {
    const { key } = await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week" }, OWNER);
    await expect(acceptPlan(key, OWNER, new Date("2026-12-05T20:50:00Z"))).rejects.toThrow(/خلصت/);
  });
  it("a goal that is behind is told once a day, however many times the pass runs", async () => {
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week", ifBehind: "plan" }, OWNER);
    await createGoal({ name: "صرف", counts: "spend", target: 150, period: "week" }, OWNER); // 200 of 150: reached
    const a = await evaluateGoals(NOW);
    const b = await evaluateGoals(new Date(NOW.getTime() + 3_600_000));
    expect(a).toEqual({ checked: 2, behind: 1, acted: 1 });
    expect(b.acted).toBe(0);
    expect([...h.notices.keys()]).toEqual(["goal:goal:2026-12-02".replace("goal:goal", `goal:${(await listGoals({ now: NOW }))[0]!.key}`)]);
  });
  it("«شغّل مهمة» asks for the task once a day", async () => {
    await h.db.workflow.create({ data: { key: "catch-up", name: "نلحق", assigneeKey: "claude" } });
    await createGoal({ name: "طلبات", counts: "ordersIn", target: 700, period: "week", ifBehind: "task", ifBehindTask: "catch-up" }, OWNER);
    await evaluateGoals(NOW);
    await evaluateGoals(NOW);
    expect(h.runs).toEqual(["catch-up"]);
  });
});
