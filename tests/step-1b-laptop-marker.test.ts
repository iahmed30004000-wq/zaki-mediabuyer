/**
 * v7 · 1-B — «ما اشتغلت: بدها اللابتوب». A step the routine logged failed with ITS marker for «needs the owner's computer» is not a failure: the word says so, it is not counted as failed or stuck,
 * and the owner is told once a day at most. The marker is pinned to the routine's own text: change one without the other and this stops.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LAPTOP_MARKER, LAPTOP_WORD, failedForLaptop, laptopNoticeKey, needsLaptop } from "@/core/laptop-marker";
import { runEventRow } from "@/core/events";
import { jobCounters, jobStatus } from "@/core/jobs";
import { runSentence } from "@/core/run-state";
import { PROBLEMS, TABLE_WORD } from "@/core/run-table";
import { STATE_WORDS } from "@/core/state-word";
import { laneOfRun, stateOfRun, type ViewRun } from "@/core/tasks-view";

const graph = { nodes: [{ id: "start", type: "trigger", label: "ب" }, { id: "a", type: "step", label: "افتح واتساب" }], edges: [{ from: "start", to: "a" }] } as never;
const stamp = "2026-11-30T09:00:00.000Z";
const laptopStates = { a: { status: "failed", at: stamp, note: LAPTOP_MARKER } } as never;
const brokenStates = { a: { status: "failed", at: stamp, error: "خطأ بالشبكة" } } as never;
const run = (status: string, nodeStates: unknown): ViewRun => ({ id: "r", jobKey: "j", status, trigger: "schedule", scheduledFor: stamp, startedAt: stamp, heartbeatAt: null, finishedAt: stamp, endReason: null, summary: null, doneBy: null, nodeStates: nodeStates as never });

describe("the marker is the routine's own words", () => {
  it("the routine text (docs/CLAUDE_ROUTINE.md) tells the agent to write exactly this marker in the note of the failed step", () => {
    const doc = readFileSync("docs/CLAUDE_ROUTINE.md", "utf8");
    expect(doc).toContain(`note "${LAPTOP_MARKER}"`);
    expect(doc).toMatch(/سجّلها failed مع note/);
  });
  it("it reads the marker in the note or the error of a FAILED step, and nowhere else", () => {
    expect(needsLaptop(laptopStates)).toBe(true);
    expect(needsLaptop({ a: { status: "failed", at: stamp, error: `${LAPTOP_MARKER} (واتساب)` } } as never)).toBe(true);
    expect(needsLaptop(brokenStates)).toBe(false);
    // a step that really broke next to a laptop one: a real failure — its error stays in view
    expect(needsLaptop({ a: { status: "failed", at: stamp, note: LAPTOP_MARKER }, b: { status: "failed", at: stamp, error: "خطأ بالشبكة" } } as never)).toBe(false);
    expect(needsLaptop({ a: { status: "done", at: stamp, note: LAPTOP_MARKER } } as never)).toBe(false);
    expect(needsLaptop(null)).toBe(false);
    expect(failedForLaptop({ status: "ok", nodeStates: laptopStates })).toBe(false);
  });
});

describe("what the screens say", () => {
  it("the run's word is its own — never «وقفت» — and the sentence says it too; a real failure is untouched", () => {
    expect(stateOfRun(run("failed", laptopStates), graph)).toBe("laptop");
    expect(STATE_WORDS.laptop.word).toBe("ما اشتغلت: بدها اللابتوب");
    expect(STATE_WORDS.laptop.tone).not.toBe("danger");
    expect(runSentence({ graph: graph, assigneeName: null }, run("failed", laptopStates) as never, new Date(stamp))).toBe(LAPTOP_WORD);
    expect(stateOfRun(run("failed", brokenStates), graph)).toBe("fail");
    expect(runSentence({ graph: graph, assigneeName: null }, run("failed", brokenStates) as never, new Date(stamp))).toContain("وقفت عند 1");
  });
  it("it is not a stuck lane, not a problem row, not a failed badge", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const day = { from: Date.parse("2026-11-30T03:00:00Z"), to: Date.parse("2026-12-01T03:00:00Z") };
    const job = { graceMin: 15, graph };
    expect(laneOfRun(run("failed", laptopStates), job as never, [], now, day)).toBeNull();
    expect(laneOfRun(run("failed", brokenStates), job as never, [], now, day)).toBe("stuck");
    expect(PROBLEMS.has("laptop")).toBe(false);
    expect(TABLE_WORD.laptop).toBe(LAPTOP_WORD);
    const like = { enabled: true, kind: "recurring", finishedAt: null, endsAt: null } as never;
    const badge = jobStatus(like, { status: "failed", laptop: true }, now);
    expect(badge).toMatchObject({ key: "laptop", label: LAPTOP_WORD });
    expect(jobCounters([badge]).problem).toBe(0);
    expect(jobStatus(like, { status: "failed" }, now).key).toBe("failed");
  });
});

describe("the day line", () => {
  it("a laptop run is its own dot, never counted with the failed ones", async () => {
    const { dayLine } = await import("@/core/timeline");
    const job = { key: "j", name: "مهمة", schedule: "0 9 * * *", enabled: true, kind: "recurring", runsAt: null, endsAt: null, graceMin: 15, weekdays: null, since: null, muted: false } as never;
    const mk = (id: string, laptop: boolean) => ({ id, jobKey: "j", startedAt: "2026-11-30T06:00:00.000Z", status: "failed", trigger: "schedule", scheduledFor: "2026-11-30T06:00:00.000Z", ...(laptop ? { laptop: true } : {}) });
    const day = (r: unknown) => dayLine([job], [r as never], { from: new Date("2026-11-30T03:00:00Z"), to: new Date("2026-12-01T03:00:00Z") }, new Date("2026-11-30T10:00:00Z"));
    expect(day(mk("a", true)).counts).toMatchObject({ laptop: 1, failed: 0 });
    expect(day(mk("b", false)).counts).toMatchObject({ laptop: 0, failed: 1 });
  });
});

describe("the notice: one a day at most", () => {
  const f = { kind: "run.failed" as const, jobKey: "j", jobName: "مهمة", detail: "x" };
  it("two runs on the same Amman day give the same key (so one notice), the next day another; a real failure keeps its own key per run", () => {
    const a = runEventRow({ ...f, runId: "r1", laptop: true, scheduledFor: new Date("2026-11-30T07:00:00Z") });
    const b = runEventRow({ ...f, runId: "r2", laptop: true, scheduledFor: new Date("2026-11-30T15:00:00Z") });
    const c = runEventRow({ ...f, runId: "r3", laptop: true, scheduledFor: new Date("2026-12-01T07:00:00Z") });
    expect(a.key).toBe(b.key);
    expect(a.key).not.toBe(c.key);
    expect(a.key).toBe(laptopNoticeKey(new Date("2026-11-30T07:00:00Z")));
    expect(a.title).toContain(LAPTOP_WORD);
    expect(a.urgency).toBe("yellow");
    expect(runEventRow({ ...f, runId: "r1", scheduledFor: new Date("2026-11-30T07:00:00Z") }).key).toBe("run.failed:r1");
  });
});
