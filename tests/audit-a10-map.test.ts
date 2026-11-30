/**
 * AUDIT A10 (D123): the approved task map. Schedules the old clock could not say (several times a day, every other day from a date), a preview that touches
 * nothing, and an apply that deletes exactly what was previewed, keeps the kept task, makes one card per task without one, and does nothing twice.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ jobs: [] as Row[], going: 0, deleted: [] as string[], cards: [] as Row[] }));

vi.mock("@/server/db", () => {
  const workflow = {
    findMany: async ({ where }: Row = {}) => (where?.key?.in ? s.jobs.filter((j) => where.key.in.includes(j.key)) : [...s.jobs].sort((a, b) => (a.number ?? 999) - (b.number ?? 999))),
    create: async ({ data }: Row) => {
      const row = { id: `id-${data.key}`, ...data };
      s.jobs.push(row);
      return row;
    },
    update: async ({ where, data }: Row) => Object.assign(s.jobs.find((j) => j.key === where.key)!, data),
    updateMany: async ({ where, data }: Row) => s.jobs.filter((j) => j.key === where.key && j.wsCardId === null).forEach((j) => Object.assign(j, data)),
  };
  return { db: { workflow, workflowRun: { count: async () => s.going }, workflowVersion: { create: async () => ({}) } } };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/job-map", () => ({
  nextJobNumber: async () => Math.max(0, ...s.jobs.map((j) => j.number ?? 0)) + 1,
  withNumberLock: async (fn: (tx: unknown) => unknown) => fn((await import("@/server/db")).db),
}));
vi.mock("@/server/workflow-delete", () => ({
  deleteWorkflowPermanently: async (key: string) => {
    s.deleted.push(key);
    s.jobs = s.jobs.filter((j) => j.key !== key);
  },
}));

import { isValidCron, nextRuns, runsBetween } from "@/core/cron";
import { planMap, TaskMap } from "@/core/job-map-sync";
import { applyMap, previewMap } from "@/server/job-map-sync";

const amman = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

describe("the new schedules", () => {
  const from = new Date("2026-11-29T00:00:00+03:00");

  it("several times in one day, and another hour on Friday", () => {
    const x = "0 5,8 * * 0-4,6;30 6 * * 0-4,6;0 11 * * 5";
    expect(isValidCron(x)).toBe(true);
    // Thursday 3/12 then Friday 4/12
    expect(runsBetween(x, new Date("2026-12-03T00:00:00+03:00"), new Date("2026-12-05T00:00:00+03:00")).map(amman)).toEqual(["03/12, 05:00", "03/12, 06:30", "03/12, 08:00", "04/12, 11:00"]);
  });

  it("every other day counted from a date, across the end of a month, and never before it", () => {
    const x = "40 22 * * * /2@2026-11-29";
    expect(nextRuns(x, from, 4).map(amman)).toEqual(["29/11, 22:40", "01/12, 22:40", "03/12, 22:40", "05/12, 22:40"]);
    expect(nextRuns(x, new Date("2026-11-20T00:00:00+03:00"), 1, 20).map(amman)).toEqual(["29/11, 22:40"]);
  });

  it("refuses what it cannot read", () => {
    for (const bad of ["40 22 * * * /1@2026-11-29", "40 22 * * * /2@2026-02-31", "40 22 * * * every", "0 5 * * *;nonsense", Array(9).fill("0 5 * * *").join(";")]) expect(isValidCron(bad), bad).toBe(false);
  });
});

const job = (key: string, name: string, over: Row = {}): Row => ({ id: `id-${key}`, key, name, number: s.jobs.length + 1, schedule: "0 9 * * *", scheduleText: "كل يوم 9", assigneeKey: "claude", wsCardId: null, ...over });
const task = (key: string, name: string, over: Row = {}) => ({ key, name, owner: "claude", domain: "ops", schedule: "5 10 * * *", scheduleText: "كل يوم 10:05", ...over });
const MAP = TaskMap.parse({ keep: ["kept-one"], tasks: [task("kept-one", "الباقية", { schedule: "1 1 * * *" }), task("new-a", "الأولى", { card: "card-aaaaaa" }), task("new-b", "التانية", { owner: "muse", quiet: true })] });

function door(fail = false) {
  return {
    cfg: { base: "https://ws.example", token: "t", boardId: "board1" },
    fetch: (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/boards")) return new Response(JSON.stringify({ data: [{ id: "board1" }] }));
      const key = (init!.headers as Record<string, string>)["idempotency-key"];
      s.cards.push({ key, body: JSON.parse(String(init!.body)) });
      return fail ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ data: { id: `made-${key}` } }));
    }) as unknown as typeof fetch,
  };
}
const actor = { type: "user" as const, id: "u" };

beforeEach(() => {
  Object.assign(s, { jobs: [], going: 0, deleted: [], cards: [] });
  s.jobs.push(job("old-1", "قديمة"));
  s.jobs.push(job("kept-one", "الباقية", { schedule: "35 14 * * *" }));
  s.jobs.push(job("old-2", "قديمة تانية"));
});

describe("the preview", () => {
  it("names what would go, what would be made and what stays — and touches nothing", async () => {
    const p = await previewMap(MAP);
    expect(p.remove.map((r) => r.key)).toEqual(["old-1", "old-2"]);
    expect(p.create.map((c) => c.key)).toEqual(["new-a", "new-b"]);
    expect(p.kept.map((k) => k.key)).toEqual(["kept-one"]);
    expect(p.newCards).toEqual(["kept-one", "new-b"]);
    expect(p.copy).toHaveLength(2);
    expect(s.deleted).toEqual([]);
    expect(s.jobs).toHaveLength(3);
  });

  it("says what is wrong with a map before anything else", () => {
    const bad = TaskMap.parse({ keep: ["ghost"], tasks: [task("x1", "نفس", { schedule: "99 99 * * *" }), task("x1", "نفس")] });
    expect(planMap([], bad).errors.join(" | ")).toMatch(/مفتاح مكرر.*اسم مكرر.*الموعد مش مفهوم.*مش موجودة بالموقع/);
  });
});

describe("applying", () => {
  it("deletes exactly the previewed ones, leaves the kept task's schedule, and links every task to a card", async () => {
    const r = await applyMap(MAP, 2, actor, new Date("2026-11-30T18:00:00Z"), door());
    expect(s.deleted).toEqual(["old-1", "old-2"]);
    expect(r).toMatchObject({ deleted: 2, created: 2, cardsMade: 2, cardsFailed: [] });
    expect(s.jobs.find((j) => j.key === "kept-one")).toMatchObject({ schedule: "35 14 * * *", wsCardId: "made-mb-job-kept-one" });
    expect(s.jobs.find((j) => j.key === "new-a")).toMatchObject({ wsCardId: "card-aaaaaa", assigneeKey: "claude", executor: "claude_mcp", wake: "self", enabled: true });
    expect(s.jobs.find((j) => j.key === "new-b")).toMatchObject({ assigneeKey: "muse", executor: "muse", notifyOn: ["failed", "stuck"] });
    expect(r.table.every((t) => t.linked)).toBe(true);
    expect(s.cards.map((c) => c.key)).toEqual(["mb-job-kept-one", "mb-job-new-b"]);
  });

  it("a second run of the same map deletes nothing and makes no card again", async () => {
    await applyMap(MAP, 2, actor, new Date(), door());
    s.deleted = [];
    s.cards = [];
    const again = await previewMap(MAP);
    expect(again.remove).toEqual([]);
    await applyMap(MAP, 0, actor, new Date(), door());
    expect(s.deleted).toEqual([]);
    expect(s.cards).toEqual([]);
  });

  it("a count that is not the preview's, or a task that is running, stops it before anything is deleted", async () => {
    await expect(applyMap(MAP, 3, actor, new Date(), door())).rejects.toThrow("المعاينة قديمة");
    s.going = 1;
    await expect(applyMap(MAP, 2, actor, new Date(), door())).rejects.toThrow("شغّالة");
    expect(s.deleted).toEqual([]);
    expect(s.jobs).toHaveLength(3);
  });

  it("a Workspace that refuses leaves the tasks made and says which have no card", async () => {
    const r = await applyMap(MAP, 2, actor, new Date(), door(true));
    expect(r.created).toBe(2);
    expect(r.cardsFailed.length).toBeGreaterThan(0);
    expect(r.table.find((t) => t.key === "new-b")!.linked).toBe(false);
  });
});
