/**
 * THE ONE RULE OF «فاتت» (LEGO S2c, src/core/missed-rule.ts): «هلق» (/tasks lanes, the home) and the day board (جدول اليوم) read the same fixtures and name the same missed tasks — whether or not the watchdog has written a `missed` run yet.
 */
import { describe, expect, it } from "vitest";
import { isMissedSlot, slotWasExpected, MISSED_DEFAULT_GRACE_MIN } from "@/core/missed-rule";
import { buildDayBoard, buildNow, type ViewJob, type ViewRun } from "@/core/tasks-view";
import { missedMoments, workdayBounds, type LineJob, type LineRun } from "@/core/timeline";

const NOW = new Date("2026-11-22T17:00:00.000Z"); // 20:00 Amman; the working day is Nov 22 06:00 → Nov 23 06:00 Amman
const at = (hhmm: string) => new Date(`2026-11-22T${hhmm}:00.000Z`).toISOString();
const graph = { nodes: [{ id: "start", type: "trigger" as const, label: "بداية" }, { id: "a", type: "step" as const, label: "خطوة a", executor: "claude_mcp" as const }], edges: [{ from: "start", to: "a" }] };
const job = (key: string, schedule: string | null, over: Partial<ViewJob> = {}): ViewJob => ({ key, number: 1, name: `مهمة ${key}`, domain: "ads", kind: "recurring", schedule, scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: "claude", graph, ...over });
const run = (id: string, jobKey: string, status: string, over: Partial<ViewRun> = {}): ViewRun => ({ id, jobKey, status, trigger: "schedule", scheduledFor: null, startedAt: at("06:01"), heartbeatAt: null, finishedAt: null, endReason: null, summary: null, doneBy: null, nodeStates: {}, ...over });

describe("the two pure functions", () => {
  it("a slot is missed once its grace passed (strictly), with the default of 15 minutes", () => {
    const slot = Date.parse(at("06:00"));
    expect(MISSED_DEFAULT_GRACE_MIN).toBe(15);
    expect(isMissedSlot(slot, 15, slot + 15 * 60_000)).toBe(false);
    expect(isMissedSlot(slot, 15, slot + 15 * 60_000 + 1)).toBe(true);
    expect(isMissedSlot(slot, undefined, slot + 16 * 60_000)).toBe(true);
    expect(isMissedSlot(slot, 30, slot + 16 * 60_000)).toBe(false);
  });
  it("a slot older than the job (or than its last schedule change) was never expected", () => {
    const slot = Date.parse(at("06:00"));
    expect(slotWasExpected(slot, null)).toBe(true);
    expect(slotWasExpected(slot, undefined)).toBe(true);
    expect(slotWasExpected(slot, at("05:59"))).toBe(true);
    expect(slotWasExpected(slot, at("06:00"))).toBe(true);
    expect(slotWasExpected(slot, at("06:01"))).toBe(false);
  });
});

// 09:00 Amman = 06:00Z · 10:00 = 07:00Z · 12:00 = 09:00Z · 19:55 = 16:55Z
const jobs: ViewJob[] = [
  job("derived", "0 9 * * *"), // no run was ever written: the worker was down
  job("written", "0 10 * * *"), // the watchdog wrote the missed run
  job("grace", "55 19 * * *"), // 5 minutes ago: still inside its grace
  job("newborn", "0 9 * * *", { since: at("10:00") }), // made after the slot
  job("answered", "0 9 * * *"),
  job("off", "0 9 * * *", { enabled: false }),
  job("later-ok", "0 9,12 * * *"), // the first slot missed, the second one ran
  job("manual", null, { kind: "manual" }),
];
const runs: ViewRun[] = [
  run("m1", "written", "missed", { scheduledFor: at("07:00"), startedAt: at("07:00"), endReason: "missed", summary: "فاتت: ما وصل أي تسجيل" }),
  run("o1", "answered", "ok", { scheduledFor: at("06:00"), startedAt: at("06:01"), finishedAt: at("06:05") }),
  run("o2", "later-ok", "ok", { scheduledFor: at("09:00"), startedAt: at("09:01"), finishedAt: at("09:05") }),
];

const lineJobs = (js: ViewJob[]): LineJob[] => js.map((j) => ({ key: j.key, name: j.name, schedule: j.schedule, enabled: j.enabled, kind: j.kind, graceMin: j.graceMin, since: j.since ?? null }));
const lineRuns = (rs: ViewRun[]): LineRun[] => rs.map((r) => ({ id: r.id, jobKey: r.jobKey, startedAt: r.startedAt, status: r.status, trigger: r.trigger, scheduledFor: r.scheduledFor }));

describe("«فاتت» on /tasks and on the day board", () => {
  const bounds = workdayBounds(NOW);
  const now = buildNow({ jobs, runs, tasks: [], names: { claude: "Claude" }, now: NOW });
  const board = buildDayBoard({ jobs, runs, bounds, now: NOW, names: { claude: "Claude" } });
  const fromLanes = now.lanes.filter((l) => l.key === "missed").flatMap((l) => l.cards.map((c) => c.jobKey)).sort();
  const fromBoard = [...new Set(board.rows.filter((r) => r.state === "missed").map((r) => r.jobKey))].sort();

  it("name the same tasks (the same fixtures through both) — ONE VERDICT (v7 · 1-A): only the row the clock wrote says «فاتت»", () => {
    expect(fromBoard).toEqual(["written"]);
    expect(fromLanes).toEqual(fromBoard);
  });

  it("a moment with no row of the clock gets no «فاتت» card: the board reads it «بلا حكم» with its reason; the one the clock wrote keeps its run: the page of the run and «تجاهل»", () => {
    expect(now.lanes.find((l) => l.key === "missed")!.cards.find((c) => c.jobKey === "derived")).toBeUndefined();
    expect(board.rows.filter((r) => r.jobKey === "derived").map((r) => [r.state, r.line])).toEqual([["unjudged", "أقدم من نظر الساعة"]]);
    const written = now.lanes.find((l) => l.key === "missed")!.cards.find((c) => c.jobKey === "written")!;
    expect(written).toMatchObject({ runId: "m1" });
    expect(written.actions.map((a) => a.key)).toEqual(["run_now", "dismiss"]);
  });

  it("a later good run does not un-miss an earlier moment (as today); a moment inside its grace, one older than the job, an answered one, a switched-off task and a manual one never miss", () => {
    const keys = missedMoments(lineJobs(jobs), lineRuns(runs), bounds, NOW).map((m) => m.jobKey).sort();
    expect(keys).toEqual(["written"]);
  });

  it("the home's count (needs) is the stuck lane plus these same missed tasks", () => {
    expect(now.needs).toBe(fromLanes.length);
  });

  it("when the clock writes the missed run afterwards the task joins the «فاتت» ones: one card each, and the lanes and the board still name the same tasks", () => {
    const written: ViewRun[] = [...runs, run("m2", "derived", "missed", { scheduledFor: at("06:00"), startedAt: at("06:00"), endReason: "missed" })];
    const n2 = buildNow({ jobs, runs: written, tasks: [], names: {}, now: NOW });
    const b2 = buildDayBoard({ jobs, runs: written, bounds, now: NOW, names: {} });
    const lanes2 = n2.lanes.find((l) => l.key === "missed")!.cards.map((c) => c.jobKey).sort();
    expect(lanes2).toEqual(["derived", "written"]);
    expect([...new Set(b2.rows.filter((r) => r.state === "missed").map((r) => r.jobKey))].sort()).toEqual(lanes2);
  });
});
