/**
 * v7 · STEP 1-A — ONE RECORD PER SLOT, ONE VERDICT (docs/design/BUILD-ORDER.md, step 1-A). Each block is one line of the step's Definition of Done and was written to FAIL before the step
 * (a late run made a second row and left «فاتت» standing; the day line worked «فاتت» out by itself; a one-time task had no card; the weekly counter did not exist).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audit: vi.fn() }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: (...a: unknown[]) => h.audit(...a) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { runWatchdog, watchPlan, loadSnapshot } from "@/jobs/watchdog";
import { logRun } from "@/server/workflows";
import { pickRepair, isLateRun, slotOfLateRun, LATE_WORD, REPAIR_WINDOW_H } from "@/core/slot-repair";
import { missedWeek } from "@/core/missed-week";
import { dayLine, UNJUDGED_WHY, type LineJob } from "@/core/timeline";
import { runSentence } from "@/core/run-state";
import { actionsFor, buildNow, type ViewJob, type ViewRun } from "@/core/tasks-view";
import { jobStatus } from "@/core/jobs";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));
const OLD = new Date(Date.UTC(2026, 10, 1));
const SLOT = "2026-11-22T07:00:00.000Z";
const ACTOR = { type: "agent" as const, id: "claude" };

async function boot() {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.db.lock.held = false;
  await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", lastSeenAt: new Date("2026-12-31T00:00:00Z") } });
  await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h-claude", prefix: "mb_claude", actorKey: "claude" } });
  // 10:00 Amman = 07:00Z
  await h.db.workflow.create({ data: { ...jobRow("daily", ["read", "judge"]), schedule: "0 10 * * *", createdAt: OLD } });
  await runWatchdog(Z(7, 20)); // the clock writes «فاتت» for the 07:00Z slot
}

describe("a late run repairs the SAME record of its slot", () => {
  beforeEach(boot);
  const missedRow = () => rows("workflowRun")[0]!;

  it("the clock wrote one «فاتت» row and one notice (the starting point)", () => {
    expect(rows("workflowRun")).toHaveLength(1);
    expect(missedRow()).toMatchObject({ status: "missed", ref: `slot-${SLOT}` });
    expect(rows("notification")).toHaveLength(1);
  });

  it("way 2 — its own reference WITH scheduled_for: one row, «تمّت · متأخرة», the notice withdrawn", async () => {
    const before = missedRow().id;
    await logRun({ job: "daily", ref: "mine-1", scheduled_for: SLOT, status: "ok", summary: "خلصت الجولة", started_at: Z(7, 40).toISOString() }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(missedRow()).toMatchObject({ id: before, ref: "mine-1", status: "ok", summary: "خلصت الجولة", endReason: null });
    expect(missedRow().scheduledFor.toISOString()).toBe(SLOT);
    expect(isLateRun({ scheduledFor: missedRow().scheduledFor, startedAt: missedRow().startedAt }, 15)).toBe(true);
    expect(rows("notification")).toHaveLength(0);
  });

  it("way 3 — its own reference and NO scheduled_for, after the grace: it still answers the slot it owed", async () => {
    await logRun({ job: "daily", ref: "mine-2", status: "ok", summary: "تمّت" }, ACTOR, "mcp", Z(7, 50), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(missedRow()).toMatchObject({ ref: "mine-2", status: "ok" });
    expect(rows("notification")).toHaveLength(0);
  });

  it("the doer's later words under its own reference land on the same row (no second row, ever)", async () => {
    await logRun({ job: "daily", ref: "mine-3", scheduled_for: SLOT, status: "running" }, ACTOR, "mcp", Z(7, 41), { actorKey: "claude" });
    await logRun({ job: "daily", ref: "mine-3", status: "ok", summary: "خلصت" }, ACTOR, "mcp", Z(7, 55), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(missedRow()).toMatchObject({ ref: "mine-3", status: "ok", summary: "خلصت" });
  });

  it("a notice the hour's digest already carried is NOT taken back (nothing is un-sent)", async () => {
    rows("notification")[0]!.sentAt = Z(7, 30);
    await logRun({ job: "daily", ref: "mine-4", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("notification")).toHaveLength(1);
  });

  it("a MANUAL run answers no slot: it is a row of its own and the slot stays «فاتت»", async () => {
    await logRun({ job: "daily", ref: "manual-1", trigger: "manual", status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(2);
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(1);
  });

  it("the clock's own writes never repair (they are the ones that write «فاتت»)", async () => {
    await runWatchdog(Z(7, 59));
    expect(rows("workflowRun")).toHaveLength(1);
    expect(missedRow().status).toBe("missed");
  });
});

describe("a doer's late log closes the request for that slot, whatever reference it uses", () => {
  beforeEach(boot);
  it("the request for the slot is closed by task and slot, not by the reference alone", async () => {
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: `slot-${SLOT}`, kind: "manual_run", title: "شغّل", assignee: "claude", status: "open", scheduledFor: new Date(SLOT), expiresAt: Z(8, 0) } });
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: "slot-other", kind: "manual_run", title: "تانية", assignee: "claude", status: "open", scheduledFor: new Date("2026-11-22T10:00:00.000Z"), expiresAt: Z(12, 0) } });
    await logRun({ job: "daily", ref: "mine-9", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    const hs = rows("handoff");
    expect(hs.find((x) => x.title === "شغّل")).toMatchObject({ status: "done", doneBy: "claude" });
    expect(hs.find((x) => x.title === "تانية")).toMatchObject({ status: "open" });
  });
});

describe("the repaired slot STAYS the same slot (the clock must not write «فاتت» for it again)", () => {
  beforeEach(boot);
  it("way 3 keeps the slot's moment: a second pass of the clock writes nothing", async () => {
    await logRun({ job: "daily", ref: "mine-2", status: "ok", summary: "تمّت" }, ACTOR, "mcp", Z(7, 50), { actorKey: "claude" });
    expect(rows("workflowRun")[0]!.scheduledFor.toISOString()).toBe(SLOT);
    const again = await runWatchdog(Z(7, 52));
    expect(again.applied).toEqual({});
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("notification")).toHaveLength(0);
  });
  it("way 1 — the slot's own reference: the notice goes, the row reads late from the real start, the request for the slot closes", async () => {
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: `slot-${SLOT}`, kind: "manual_run", title: "شغّل", assignee: "claude", status: "open", scheduledFor: new Date(SLOT), expiresAt: Z(8, 0) } });
    await logRun({ job: "daily", ref: `slot-${SLOT}`, status: "ok", summary: "خلصت", started_at: Z(7, 40).toISOString() }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    const row = rows("workflowRun")[0]!;
    expect(row).toMatchObject({ status: "ok", ref: `slot-${SLOT}` });
    expect(row.startedAt.toISOString()).toBe(Z(7, 40).toISOString());
    expect(isLateRun({ scheduledFor: row.scheduledFor, startedAt: row.startedAt }, 15)).toBe(true);
    expect(rows("notification")).toHaveLength(0);
    expect(rows("handoff")[0]).toMatchObject({ status: "done" });
  });
  it("way 1 with a first word of «running» (not an end): the row is taken, no refusal, no notice; a call with no status does not just rewrite the start", async () => {
    await logRun({ job: "daily", ref: `slot-${SLOT}`, status: "running" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("workflowRun")[0]).toMatchObject({ status: "running", ref: `slot-${SLOT}` });
    expect(rows("notification").filter((n) => String(n.key ?? "").startsWith("run.missed"))).toHaveLength(0);
  });
  it.each(["failed", "skipped", "waiting", "running"])("a late run that says «%s» repairs the same row too", async (status) => {
    await logRun({ job: "daily", ref: `late-${status}`, scheduled_for: SLOT, status: status as never }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("workflowRun")[0]).toMatchObject({ ref: `late-${status}`, status });
    // a failed run may raise its own failure notice; the «فاتت» notice must be gone
    expect(rows("notification").filter((n) => String(n.key ?? "").startsWith("run.missed"))).toHaveLength(0);
  });
  it("the request the clock opened when it asked the doer to log (a queued row under the slot's reference) is answered by a run under another reference", async () => {
    // `ask_log`: a queued run under the slot's own reference holds the slot, and a request for the doer
    for (const t of ["workflowRun", "notification"] as const) rows(t).length = 0;
    const wf = rows("workflow")[0]!;
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: `slot-${SLOT}`, status: "queued", trigger: "schedule", source: "worker", startedAt: Z(7, 31), scheduledFor: new Date(SLOT), nodeStates: {} } });
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: `slot-${SLOT}`, kind: "manual_run", title: "سجّل", assignee: "claude", status: "open", scheduledFor: new Date(SLOT), expiresAt: Z(8, 0) } });
    await logRun({ job: "daily", ref: "mine-q", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("workflowRun")[0]).toMatchObject({ ref: "mine-q", status: "ok" });
    expect(rows("handoff")[0]).toMatchObject({ status: "done" });
  });
  it("only the clock's «run it» request closes by slot: an owner's question on the same slot stays open", async () => {
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: "ask-1", kind: "needs_input", title: "سؤال", assignee: "owner", status: "open", scheduledFor: new Date(SLOT), expiresAt: Z(12, 0) } });
    await logRun({ job: "daily", ref: "mine-n", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("handoff")[0]).toMatchObject({ status: "open" });
  });
  it("a second late run under yet another reference, after the slot is answered, is a row of its own (the slot has its record)", async () => {
    await logRun({ job: "daily", ref: "first", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    await logRun({ job: "daily", ref: "second", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 46), { actorKey: "claude" });
    expect(rows("workflowRun").filter((r) => r.ref === "first")).toHaveLength(1);
    expect(rows("workflowRun")).toHaveLength(2);
  });
  it("the clock does not write «فاتت» for a slot a doer logged under a reference of its own between the plan and the write", async () => {
    const wf = rows("workflow")[0]!;
    rows("workflowRun").length = 0;
    rows("notification").length = 0;
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "own", status: "ok", trigger: "schedule", source: "mcp", startedAt: Z(7, 40), scheduledFor: new Date(SLOT), nodeStates: {} } });
    const { applyWatch } = await import("@/jobs/watchdog");
    const res = await applyWatch([{ type: "miss", jobKey: "daily", slot: SLOT }], Z(7, 41));
    expect(res.applied).toEqual({});
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("notification")).toHaveLength(0);
  });
});

describe("a one-time task is closed once", () => {
  beforeEach(boot);
  it("«سكّرها» on the missed run of a one-time task closes the run AND the task; a repeating task stays open", async () => {
    const { closeRun } = await import("@/server/run-actions");
    await h.db.workflow.create({ data: { ...jobRow("once-job", ["read"]), kind: "once", schedule: null, runsAt: new Date(SLOT), createdAt: OLD } });
    await runWatchdog(Z(7, 20));
    const miss = rows("workflowRun").find((r) => r.status === "missed" && r.ref === `slot-${SLOT}` && rows("workflow").find((w) => w.id === r.workflowId)?.key === "once-job")!;
    await closeRun("once-job", miss.id, { type: "user", id: "o" }, Z(8));
    expect(rows("workflow").find((w) => w.key === "once-job")!.finishedAt).toBeTruthy();
    const daily = rows("workflowRun").find((r) => r.status === "missed" && rows("workflow").find((w) => w.id === r.workflowId)?.key === "daily")!;
    await closeRun("daily", daily.id, { type: "user", id: "o" }, Z(8));
    expect(rows("workflow").find((w) => w.key === "daily")!.finishedAt ?? null).toBeNull();
  });
});

describe("the repair is not a way to hide somebody else's miss", () => {
  beforeEach(boot);
  it("a doer that names no slot may repair only the slot of a job that is its own", async () => {
    await h.db.workflow.update({ where: { key: "daily" }, data: { assigneeKey: "muse" } });
    await logRun({ job: "daily", ref: "stranger", status: "ok" }, ACTOR, "mcp", Z(7, 50), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(2);
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(1);
    expect(rows("notification")).toHaveLength(1);
    // the job's own doer does repair it
    await logRun({ job: "daily", ref: "owner-doer", status: "ok" }, { type: "agent", id: "muse" }, "mcp", Z(7, 55), { actorKey: "muse" });
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(0);
  });
  it("a run an event started answers no slot", async () => {
    await logRun({ job: "daily", ref: "ev-1", trigger: "event", status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("workflowRun")).toHaveLength(2);
  });
  it("a request another agent has CLAIMED is not closed by somebody else's late run (only an open one, by slot)", async () => {
    await h.db.handoff.create({ data: { workflowKey: "daily", runRef: `slot-${SLOT}`, kind: "manual_run", title: "مأخوذ", assignee: "muse", status: "claimed", claimedBy: "muse", scheduledFor: new Date(SLOT), expiresAt: Z(8, 0) } });
    await logRun({ job: "daily", ref: "mine-x", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    expect(rows("handoff")[0]).toMatchObject({ status: "claimed" });
  });
  it("the audit row keeps what was hidden: the old reference, the slot and the real start", async () => {
    h.audit.mockClear();
    await logRun({ job: "daily", ref: "mine-a", scheduled_for: SLOT, status: "ok", started_at: Z(7, 40).toISOString() }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    const call = h.audit.mock.calls.find((c) => c[1] === "workflow.late_repair")!;
    expect(call[3]).toMatchObject({ before: { status: "missed", ref: `slot-${SLOT}`, scheduledFor: SLOT, startedAt: SLOT }, after: { job: "daily", status: "ok", ref: "mine-a", at: Z(7, 45).toISOString() } });
  });
});

describe("pure rules of the repair", () => {
  const job = { kind: "recurring", schedule: "0 10 * * *", graceMin: 15 };
  const slot = new Date(SLOT);
  const missed = [{ id: "m", scheduledFor: slot }];
  it("names the slot a late run answers (the slot it names, else the nearest to its start, else none)", () => {
    expect(slotOfLateRun(job, { trigger: "schedule", scheduledFor: new Date("2026-11-22T07:00:40Z"), startedAt: Z(9) })?.toISOString()).toBe(SLOT);
    expect(slotOfLateRun(job, { trigger: "schedule", startedAt: Z(7, 5) })?.toISOString()).toBe(SLOT);
    expect(slotOfLateRun(job, { trigger: "schedule", startedAt: Z(7, 50) })).toBeNull();
    expect(slotOfLateRun(job, { trigger: "manual", startedAt: Z(7, 5) })).toBeNull();
    expect(slotOfLateRun(job, { trigger: "event", startedAt: Z(7, 5) })).toBeNull();
  });
  it("picks the row of the slot, the latest missed one when no slot is named, and nothing for a manual run or a run that names another moment", () => {
    expect(pickRepair(job, { trigger: "schedule", scheduledFor: slot, startedAt: Z(8) }, missed)?.id).toBe("m");
    expect(pickRepair(job, { trigger: "schedule", startedAt: Z(8) }, missed)?.id).toBe("m");
    expect(pickRepair(job, { trigger: "manual", startedAt: Z(8) }, missed)).toBeNull();
    expect(pickRepair(job, { trigger: "schedule", scheduledFor: new Date("2026-11-22T12:00:00Z"), startedAt: Z(8) }, missed)).toBeNull();
    const later = [...missed, { id: "m2", scheduledFor: new Date("2026-11-21T07:00:00Z") }];
    expect(pickRepair(job, { trigger: "schedule", startedAt: Z(8) }, later)?.id).toBe("m");
    expect(pickRepair(job, { trigger: "schedule", startedAt: new Date(slot.getTime() + (REPAIR_WINDOW_H + 1) * 3_600_000) }, missed)).toBeNull();
  });
  it("«تمّت · متأخرة» is derived from the times: a run that began after its slot's grace", () => {
    expect(isLateRun({ scheduledFor: SLOT, startedAt: Z(7, 14) }, 15)).toBe(false);
    expect(isLateRun({ scheduledFor: SLOT, startedAt: Z(7, 16) }, 15)).toBe(true);
    expect(isLateRun({ scheduledFor: null, startedAt: Z(9) }, 15)).toBe(false);
    const view = { graph: { nodes: [{ id: "start", type: "trigger" as const, label: "بداية" }, { id: "a", type: "step" as const, label: "x" }], edges: [{ from: "start", to: "a" }] }, graceMin: 15 };
    const run = { status: "ok", startedAt: Z(7, 40).toISOString(), scheduledFor: SLOT, summary: "خلصت الجولة", nodeStates: {} };
    expect(runSentence(view, run as never, Z(8))).toBe(`${LATE_WORD} — خلصت الجولة`);
    expect(runSentence(view, { ...run, startedAt: Z(7, 2).toISOString() } as never, Z(8))).toBe("خلصت — خلصت الجولة");
  });
});

describe("one verdict: the day line never works «فاتت» out for itself", () => {
  const bounds = { from: new Date("2026-11-22T03:00:00Z"), to: new Date("2026-11-23T03:00:00Z") };
  const base: LineJob = { key: "a", name: "مهمة", schedule: "0 10 * * *", enabled: true, graceMin: 15, since: "2026-11-01T00:00:00Z" };
  it("a past slot with no row of the clock reads neutral with its reason; the clock's own row is the only «فاتت»", () => {
    const soon = dayLine([base], [], bounds, Z(7, 30));
    expect(soon.dots[0]).toMatchObject({ state: "unjudged", reason: UNJUDGED_WHY.pending });
    expect(soon.counts.missed).toBe(0);
    const old = dayLine([base], [], bounds, Z(15));
    expect(old.dots[0]).toMatchObject({ state: "unjudged", reason: UNJUDGED_WHY.old });
    const written = dayLine([base], [{ id: "m", jobKey: "a", startedAt: SLOT, status: "missed", trigger: "schedule", scheduledFor: SLOT }], bounds, Z(15));
    expect(written.dots[0]).toMatchObject({ state: "missed", runId: "m" });
  });
  it("a draft's or an unconnected agent's past slot says so (never blank, never «فاتت»)", () => {
    expect(dayLine([{ ...base, muted: true, mutedWhy: "draft" }], [], bounds, Z(9)).dots[0]).toMatchObject({ state: "unjudged", reason: UNJUDGED_WHY.draft });
    expect(dayLine([{ ...base, muted: true, mutedWhy: "unlinked" }], [], bounds, Z(9)).dots[0]).toMatchObject({ state: "unjudged", reason: UNJUDGED_WHY.unlinked });
    // and its coming slots are not drawn: nothing is expected of it
    expect(dayLine([{ ...base, muted: true, mutedWhy: "draft" }], [], bounds, Z(5)).dots).toEqual([]);
  });
  it("a muted job's past slots fold into ONE neutral dot (a busy schedule does not draw hundreds of rows)", () => {
    const busy: LineJob = { ...base, schedule: "*/5 * * * *", muted: true, mutedWhy: "unlinked" };
    const l = dayLine([busy], [], bounds, Z(15));
    expect(l.dots).toHaveLength(1);
    expect(l.dots[0]).toMatchObject({ state: "unjudged", reason: UNJUDGED_WHY.unlinked, at: "2026-11-22T14:40:00.000Z" });
  });
  it("the slots older than the clock's look-back fold into ONE neutral dot too", () => {
    const busy: LineJob = { ...base, schedule: "*/5 * * * *" };
    const dots = dayLine([busy], [], bounds, Z(23)).dots.filter((d) => d.state === "unjudged" && d.reason === UNJUDGED_WHY.old);
    expect(dots).toHaveLength(1);
  });
  it("a late run reads «تمّت · متأخرة» on the day board and the run table too", async () => {
    const { buildDayBoard } = await import("@/core/tasks-view");
    const { buildRunTable, tableWindow } = await import("@/core/run-table");
    const g = { nodes: [{ id: "start", type: "trigger" as const, label: "بداية" }, { id: "a", type: "step" as const, label: "x" }], edges: [{ from: "start", to: "a" }] };
    const job = { key: "a", number: 1, name: "مهمة", domain: "ads", kind: "recurring", schedule: "0 10 * * *", scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph: g, since: "2026-11-01T00:00:00Z" } as unknown as ViewJob;
    const run = { id: "r", jobKey: "a", status: "ok", trigger: "schedule", scheduledFor: SLOT, startedAt: Z(7, 40).toISOString(), heartbeatAt: null, finishedAt: Z(7, 45).toISOString(), endReason: null, summary: "خلصت الجولة", doneBy: "claude", nodeStates: {} } as ViewRun;
    const board = buildDayBoard({ jobs: [job], runs: [run], bounds, now: Z(9), names: {} } as never);
    expect(board.rows[0]!.line).toBe(`${LATE_WORD} — خلصت الجولة`);
    const table = buildRunTable({ jobs: [job], runs: [run], window: tableWindow({}, Z(9)), now: Z(9), names: {} } as never);
    expect(table.find((r) => r.state === "done")!.word).toBe(LATE_WORD);
  });
  it("a late run is marked on its slot's dot", () => {
    const l = dayLine([base], [{ id: "r", jobKey: "a", startedAt: Z(7, 40).toISOString(), status: "ok", trigger: "schedule", scheduledFor: SLOT }], bounds, Z(9));
    expect(l.dots[0]).toMatchObject({ state: "done", late: true });
  });
  it("the first tick after a deploy raises no alert for an old slot: nothing before the clock's first look is judged", async () => {
    await boot();
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: Z(8, 0).toISOString() } } });
    await h.db.workflow.create({ data: { ...jobRow("daily", ["read"]), schedule: "0 10 * * *", createdAt: OLD } });
    await h.db.actor.create({ data: { key: "claude", name: "Claude", lastSeenAt: new Date("2026-12-31T00:00:00Z") } });
    await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h", prefix: "mb_c", actorKey: "claude" } });
    const plan = watchPlan(await loadSnapshot(Z(8, 5)), Z(8, 5));
    expect(plan.filter((a) => a.type === "miss")).toEqual([]);
  });
});

describe("a one-time task: ONE card, and a switched-off or closed task never wears «فاتت»", () => {
  it("the missed card of a one-time task offers «شغّلها هلق» and «سكّرها»", () => {
    expect(actionsFor("missed", { once: true }).map((a) => [a.key, a.label])).toEqual([["run_now", "شغّلها هلق"], ["close", "سكّرها"]]);
    expect(actionsFor("missed").map((a) => a.key)).toEqual(["run_now", "dismiss"]);
  });
  it("the card says «ما اشتغلت»", () => {
    const g = { nodes: [{ id: "start", type: "trigger" as const, label: "بداية" }, { id: "a", type: "step" as const, label: "x" }], edges: [{ from: "start", to: "a" }] };
    const job = { key: "once1", number: 1, name: "مرة وحدة", domain: "ads", kind: "once", schedule: null, scheduleText: null, runsAt: SLOT, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph: g } as unknown as ViewJob;
    const miss = { id: "m", jobKey: "once1", status: "missed", trigger: "schedule", scheduledFor: SLOT, startedAt: SLOT, heartbeatAt: null, finishedAt: SLOT, endReason: "missed", summary: null, doneBy: null, nodeStates: {} } as ViewRun;
    const d = buildNow({ jobs: [job], runs: [miss], tasks: [], names: {}, now: Z(8, 0) });
    const card = d.lanes.find((l) => l.key === "missed")!.cards[0]!;
    expect(card.sentence).toBe("ما اشتغلت: شغّلها هلق أو سكّرها");
    expect(card.actions.map((a) => a.key)).toEqual(["run_now", "close"]);
  });
  it("a switched-off or closed task carries no «فاتت» badge, whatever its last run was", () => {
    const j = { kind: "recurring", enabled: false, finishedAt: null, endsAt: null };
    expect(jobStatus(j as never, { status: "missed" }, Z(9)).label).toBe("مطفية");
    expect(jobStatus({ ...j, enabled: true, finishedAt: "2026-11-22T06:00:00Z" } as never, { status: "missed" }, Z(9)).label).toBe("خلصت");
    expect(jobStatus({ ...j, enabled: true } as never, { status: "missed" }, Z(9)).label).toBe("فاتت");
  });
});

describe("«فاتت هالأسبوع: N · منهم انعملت بعدين: M»", () => {
  it("counts a slot once, and counts the ones another run answered afterwards (the old behaviour: two rows for one slot)", () => {
    const r = (jobKey: string, status: string, at: string) => ({ jobKey, status, scheduledFor: at });
    expect(missedWeek([r("a", "missed", SLOT), r("a", "ok", SLOT), r("b", "missed", SLOT), r("c", "ok", SLOT), r("a", "missed", "2026-11-21T07:00:00Z")])).toEqual({ missed: 3, doneLater: 1, endedNoDecision: 0 });
    expect(missedWeek([{ jobKey: "a", status: "missed", scheduledFor: null }])).toEqual({ missed: 0, doneLater: 0, endedNoDecision: 0 });
  });
  it("after the repair of step 1-A the second number stays zero", async () => {
    await boot();
    await logRun({ job: "daily", ref: "mine-w", scheduled_for: SLOT, status: "ok" }, ACTOR, "mcp", Z(7, 45), { actorKey: "claude" });
    const week = missedWeek(rows("workflowRun").map((x) => ({ jobKey: x.workflowId, status: x.status, scheduledFor: x.scheduledFor })));
    expect(week).toEqual({ missed: 0, doneLater: 0, endedNoDecision: 0 });
  });
});
