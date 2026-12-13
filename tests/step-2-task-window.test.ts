/**
 * v7 · step 2 (D244) — a window per task by its doer, and the measured length. Pure rules (src/core/task-window.ts), the length stored when a run ends well (never a conflict for the owner's save), the clock
 * judging «انقطعت» by the task's own limit, the edit door and the settings. Nothing changes on deploy: the starting numbers are today's (15 and 90) and a task with no measured length judges as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (key: string) => (key in h.settings ? h.settings[key] : key === "owner.wake_kinds" ? [] : null) }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import {
  DEFAULT_SILENCE_RULE,
  DEFAULT_WINDOW_STARTS,
  MEASURED_MIN_RUNS,
  doerKindOf,
  expectedOf,
  silenceOf,
  silenceRuleOf,
  windowStartsOf,
} from "@/core/task-window";
import { runWatchdog } from "@/jobs/watchdog";
import { watchPlan, type WatchJob } from "@/core/watch-plan";
import { loadSilenceRule, loadWindowStarts, recordMeasured, startingColumns } from "@/server/task-window";
import { PushJobsInput, upsertJobs } from "@/server/jobs";
import { LogRunInput, WorkflowCreate, WorkflowPatch, createWorkflow, logRun, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "setting"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));

describe("pure: the starting windows, today's until the owner writes his own", () => {
  it("nothing saved = today's numbers (15 and 90) for both kinds of doer", () => {
    expect(DEFAULT_WINDOW_STARTS).toEqual({ site: { graceMin: 15, silenceMin: 90 }, agent: { graceMin: 15, silenceMin: 90 } });
    expect(windowStartsOf(undefined)).toEqual(DEFAULT_WINDOW_STARTS);
    expect(windowStartsOf("junk")).toEqual(DEFAULT_WINDOW_STARTS);
    expect(silenceRuleOf(null)).toEqual(DEFAULT_SILENCE_RULE);
  });
  it("what the owner saved is used, and a number outside its range is pulled into it (never a zero window)", () => {
    const s = windowStartsOf({ site: { graceMin: 5, silenceMin: 20 }, agent: { graceMin: 9999, silenceMin: 0 } });
    expect(s.site).toEqual({ graceMin: 5, silenceMin: 20 });
    expect(s.agent.graceMin).toBe(360);
    expect(s.agent.silenceMin).toBe(5);
    expect(silenceRuleOf({ factor: 0, floorMin: 60, ceilMin: 10 })).toEqual({ factor: 1, floorMin: 60, ceilMin: 60 });
  });
  it("a recipe, a site-run wake or the site as assignee is the site's own code; anything else is an agent", () => {
    expect(doerKindOf({ recipe: "stock_alert" })).toBe("site");
    expect(doerKindOf({ wake: "site_run" })).toBe("site");
    expect(doerKindOf({ assigneeKey: "site" })).toBe("site");
    expect(doerKindOf({ assigneeKey: "muse", wake: "self" })).toBe("agent");
    expect(doerKindOf({})).toBe("agent");
  });
});

describe("pure: the expected length and the silence limit follow the measured length", () => {
  it("a number typed by hand wins over the measured one; the measured one needs enough runs; with neither it is «—»", () => {
    expect(expectedOf({ expectedMin: 20, measuredMin: 4, measuredRuns: 7 })).toEqual({ min: 20, source: "typed" });
    expect(expectedOf({ expectedMin: null, measuredMin: 4, measuredRuns: 7 })).toEqual({ min: 4, source: "measured", runs: 7 });
    expect(expectedOf({ expectedMin: null, measuredMin: 4, measuredRuns: MEASURED_MIN_RUNS - 1 })).toBeNull();
    expect(expectedOf({ expectedMin: null, measuredMin: null, measuredRuns: null })).toBeNull();
    expect(expectedOf({})).toBeNull();
  });
  it("a task with no measured length judges as before (its column, 90): nothing changes on deploy", () => {
    expect(silenceOf({ maxRunMin: 90 })).toEqual({ min: 90, source: "start" });
    expect(silenceOf({ maxRunMin: 90, measuredMin: 4, measuredRuns: 2 })).toEqual({ min: 90, source: "start" });
  });
  it("it follows the length: factor × length, never under the floor or over the ceiling; the owner's own number wins", () => {
    expect(silenceOf({ maxRunMin: 90, measuredMin: 4, measuredRuns: 7 })).toEqual({ min: 30, source: "length" }); // 12 → the floor
    expect(silenceOf({ maxRunMin: 90, measuredMin: 40, measuredRuns: 7 })).toEqual({ min: 120, source: "length" });
    expect(silenceOf({ maxRunMin: 90, measuredMin: 400, measuredRuns: 7 })).toEqual({ min: 360, source: "length" }); // the ceiling
    // an expected length typed for the sheet does not move the silence limit: nothing changes on deploy for a task that has one but no measured runs
    expect(silenceOf({ maxRunMin: 90, expectedMin: 10 } as never)).toEqual({ min: 90, source: "start" });
    expect(silenceOf({ maxRunMin: 90, silenceMin: 200, measuredMin: 4, measuredRuns: 7 })).toEqual({ min: 200, source: "typed" });
    expect(silenceOf({ maxRunMin: 90, measuredMin: 40, measuredRuns: 7 }, { factor: 2, floorMin: 10, ceilMin: 50 })).toEqual({ min: 50, source: "length" });
  });
});

describe("the settings are read safely and give a new task the window of its doer", () => {
  beforeEach(() => {
    h.settings = {};
  });
  it("no setting = today's numbers; a saved one is used, per kind of doer", async () => {
    expect(await loadWindowStarts()).toEqual(DEFAULT_WINDOW_STARTS);
    expect(await loadSilenceRule()).toEqual(DEFAULT_SILENCE_RULE);
    expect(await startingColumns({ assigneeKey: "muse" })).toEqual({ graceMin: 15, maxRunMin: 90 });
    h.settings["tasks.window_start"] = { site: { graceMin: 3, silenceMin: 10 }, agent: { graceMin: 25, silenceMin: 120 } };
    expect(await startingColumns({ recipe: "stock_alert" })).toEqual({ graceMin: 3, maxRunMin: 10 });
    expect(await startingColumns({ assigneeKey: "claude" })).toEqual({ graceMin: 25, maxRunMin: 120 });
  });
});

describe("the measured length is stored on the task when a run ends well", () => {
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: { ...jobRow("hunt", ["read"], { domain: "ops" }), createdAt: OLD } });
  });
  const wid = () => rows("workflow")[0]!.id as string;
  /** the writes of the measured length (the other plain-SQL calls are locks) */
  const writes = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.filter((c) => (c[0] as string[]).join("").includes("measuredMin"));
  const addOk = (ref: string, startMin: number, lengthMin: number | null) =>
    h.db.workflowRun.create({ data: { workflowId: wid(), ref, status: "ok", trigger: "manual", source: "mcp", startedAt: Z(8, startMin), finishedAt: lengthMin === null ? null : new Date(Z(8, startMin).getTime() + lengthMin * 60_000) } });

  it("it writes the mean of the good runs (plain SQL: the task's `updatedAt` is the owner's edit token and must not move), and writes nothing twice", async () => {
    const spy = vi.spyOn(h.db, "$executeRaw");
    await addOk("a", 0, 4);
    await addOk("b", 10, 6);
    await addOk("c", 20, null); // no end time: not one of the runs
    await recordMeasured(wid());
    expect(writes(spy)).toHaveLength(1);
    expect(writes(spy)[0]!.slice(1)).toEqual([5, 2, wid()]);
    spy.mockClear();
    // the same numbers are not written again
    rows("workflow")[0]!.measuredMin = 5;
    rows("workflow")[0]!.measuredRuns = 2;
    await recordMeasured(wid());
    expect(writes(spy)).toHaveLength(0);
  });
  it("a task with no good run yet is left empty («—», never zero)", async () => {
    const spy = vi.spyOn(h.db, "$executeRaw");
    await recordMeasured(wid());
    expect(writes(spy)).toHaveLength(0);
  });
  it("log_run: a run that ends `ok` moves the measured length; one that fails does not", async () => {
    const actor = { type: "agent" as const, id: "mcp:Claude" };
    const call = (input: Record<string, unknown>, now: Date) => logRun(LogRunInput.parse({ job: "hunt", ...input }), actor, "mcp", now, { actorKey: "claude" });
    const spy = vi.spyOn(h.db, "$executeRaw");
    const wrote = () => writes(spy).length;
    await call({ ref: "x1", status: "running" }, Z(9, 0));
    await call({ ref: "x1", status: "ok", summary: "تمّت" }, Z(9, 5));
    expect(wrote()).toBe(1);
    await call({ ref: "x2", status: "running" }, Z(10, 0));
    await call({ ref: "x2", status: "failed", summary: "وقفت" }, Z(10, 5));
    expect(wrote()).toBe(1);
  });
});

describe("the clock judges «انقطعت» by the task's own limit", () => {
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
    for (const key of ["short", "plain"]) await h.db.workflow.create({ data: { ...jobRow(key, ["read"], { assigneeKey: "claude" }), createdAt: OLD, schedule: null, kind: "manual" } });
    await h.db.actor.create({ data: { key: "claude", name: "كلود", lastSeenAt: Z(7, 59) } });
    await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h", prefix: "mb_c", actorKey: "claude" } });
    // a task measured at 4 minutes (7 runs): its limit is the floor, 30. The other has no measured length: 90, as before
    const [short] = rows("workflow").filter((w) => w.key === "short");
    short!.measuredMin = 4;
    short!.measuredRuns = 7;
    for (const w of rows("workflow")) await h.db.workflowRun.create({ data: { workflowId: w.id, ref: `r-${w.key}`, status: "running", trigger: "manual", source: "mcp", startedAt: Z(7, 0), heartbeatAt: Z(7, 0) } });
  });
  const status = (key: string) => rows("workflowRun").find((r) => r.ref === `r-${key}`)!.status;

  it("40 minutes of silence: the short task is lost, the one with no measured length is not (90 minutes, as before)", async () => {
    await runWatchdog(Z(7, 40));
    expect(status("short")).toBe("lost");
    expect(status("plain")).toBe("running");
  });
  it("25 minutes: neither. 95 minutes: both", async () => {
    await runWatchdog(Z(7, 25));
    expect([status("short"), status("plain")]).toEqual(["running", "running"]);
    await runWatchdog(Z(8, 35));
    expect([status("short"), status("plain")]).toEqual(["lost", "lost"]);
  });
  it("a limit the owner typed wins over the measured length", async () => {
    rows("workflow").find((w) => w.key === "short")!.silenceMin = 60;
    await runWatchdog(Z(7, 40));
    expect(status("short")).toBe("running");
    await runWatchdog(Z(8, 5));
    expect(status("short")).toBe("lost");
  });
});

describe("a new task starts with the window of its kind of doer (every way a task is made)", () => {
  beforeEach(() => {
    h.settings = { "tasks.window_start": { site: { graceMin: 3, silenceMin: 10 }, agent: { graceMin: 40, silenceMin: 120 } } };
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  });
  const wf = (key: string) => rows("workflow").find((w) => w.key === key)!;
  it("pushed by Claude (push_jobs): the agent's numbers", async () => {
    await upsertJobs(PushJobsInput.parse({ jobs: [{ key: "pushed", name: "مدفوعة", domain: "ads", kind: "recurring" }] }), { type: "agent", id: "mcp:Claude" }, new Date("2026-12-03T10:00:00Z"));
    expect(wf("pushed")).toMatchObject({ graceMin: 40, maxRunMin: 120 });
    expect(wf("pushed").silenceMin ?? null).toBeNull();
  });
  it("made from the site (a template): the agent's numbers, and a task with no setting saved keeps today's 15 and 90", async () => {
    const card = await createWorkflow(WorkflowCreate.parse({ name: "من الموقع" }), { type: "user", id: "u1" });
    expect(wf(card.key)).toMatchObject({ graceMin: 40, maxRunMin: 120 });
    h.settings = {};
    const plain = await createWorkflow(WorkflowCreate.parse({ name: "بلا إعداد" }), { type: "user", id: "u1" });
    expect(wf(plain.key)).toMatchObject({ graceMin: 15, maxRunMin: 90 });
  });
});

describe("«فاتت» is written only after the task's own window has closed", () => {
  const job = (key: string, graceMin: number): WatchJob => ({ key, kind: "recurring", schedule: "0 10 * * *", runsAt: null, endsAt: null, graceMin, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "self", maxRunMin: 90, createdAt: OLD, scheduleChangedAt: null, assigneeKey: "claude" });
  it("a task with a 15-minute window is missed 30 minutes after its time; one with a 60-minute window is not yet", () => {
    const plan = watchPlan({ jobs: [job("quick", 15), job("slow", 60)], runs: [], handoffs: [], approvals: [], since: OLD }, Z(7, 30)); // slot 07:00 UTC = 10:00
    expect(plan.filter((a) => a.type === "miss").map((a) => ("jobKey" in a ? a.jobKey : ""))).toEqual(["quick"]);
    const later = watchPlan({ jobs: [job("quick", 15), job("slow", 60)], runs: [], handoffs: [], approvals: [], since: OLD }, Z(8, 1));
    expect(later.filter((a) => a.type === "miss").map((a) => ("jobKey" in a ? a.jobKey : "")).sort()).toEqual(["quick", "slow"]);
  });
});

describe("the edit door: the task's own window, and back to the doer's start", () => {
  const owner = { type: "user" as const, id: "u1" };
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: { ...jobRow("hunt", ["read"], { domain: "ops", assigneeKey: "claude" }), createdAt: OLD } });
  });
  const wf = () => rows("workflow")[0]!;

  it("the numbers have their ranges (grace 1–360, silence 5–1440 or null)", () => {
    expect(WorkflowPatch.safeParse({ graceMin: 20 }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ graceMin: 0 }).success).toBe(false);
    expect(WorkflowPatch.safeParse({ graceMin: 361 }).success).toBe(false);
    expect(WorkflowPatch.safeParse({ silenceMin: 4 }).success).toBe(false);
    expect(WorkflowPatch.safeParse({ silenceMin: null }).success).toBe(true);
    expect(WorkflowPatch.safeParse({ windowReset: false }).success).toBe(false);
  });
  it("a typed grace and silence are written; null takes the typed silence off", async () => {
    await updateWorkflow("hunt", { graceMin: 25, silenceMin: 45 }, owner);
    expect(wf()).toMatchObject({ graceMin: 25, silenceMin: 45, maxRunMin: 90 });
    await updateWorkflow("hunt", { silenceMin: null }, owner);
    expect(wf().silenceMin).toBeNull();
    expect(wf().graceMin).toBe(25);
  });
  it("a reset goes back to the starting window of the task's kind of doer (the settings) and takes the typed silence off", async () => {
    h.settings["tasks.window_start"] = { site: { graceMin: 3, silenceMin: 10 }, agent: { graceMin: 40, silenceMin: 120 } };
    await updateWorkflow("hunt", { graceMin: 25, silenceMin: 45 }, owner);
    await updateWorkflow("hunt", { windowReset: true }, owner);
    expect(wf()).toMatchObject({ graceMin: 40, maxRunMin: 120, silenceMin: null });
  });
});
