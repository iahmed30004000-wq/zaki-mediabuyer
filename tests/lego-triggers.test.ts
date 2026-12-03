/**
 * LEGO · L14 — «لما …»: a start piece that is an event. The words, the checks, the draft that holds one, and the site starting the job that waits for an event — once per event, whoever fires it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draftToJob, emptyDraft, pieceStep, validateDraft } from "@/core/job-draft";
import { EVENTS, eventMatches, eventOfNode, eventRef, eventWords, validateEvent } from "@/core/triggers";
import { dryRun } from "@/core/piece-run";
import { siteConfigFrom } from "@/core/step-exec";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, notices: [] as { title: string }[], total: 7 as number | null }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async (i: { title: string }) => (h.notices.push(i), { created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: { costPerOrder: h.total }, prev: {}, avg7: {} }, products: [] }) }));

import { fireEvent, pollNumbers, pollTaskEnded } from "@/server/triggers";
import { updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const NOW = new Date("2026-11-30T10:00:00.000Z");

describe("the words and the checks", () => {
  it("six events, each with its words; a sentence for the start piece", () => {
    expect(EVENTS.map((e) => e.key)).toEqual(["file_new", "card_done", "message_word", "task_ended", "number_crossed", "goal_behind"]);
    expect(eventWords({ on: "message_word", detail: "تقرير" })).toBe("لما وصلت رسالة بتبدأ بكلمة «تقرير»");
    expect(eventWords({ on: "card_done" })).toBe("لما كرت انعلّم منجز");
  });
  it("what is missing or wrong is said", () => {
    expect(validateEvent({ on: "nope" })).toMatch(/اختار/);
    expect(validateEvent({ on: "file_new" })).toMatch(/اسم المجلد/);
    expect(validateEvent({ on: "number_crossed", detail: "كلام" })).toMatch(/الشرط/);
    expect(validateEvent({ on: "number_crossed", detail: "set:costPerOrder > 6" })).toBeNull();
    expect(validateEvent({ on: "task_ended", detail: "Bad Key" })).not.toBeNull();
    expect(validateEvent({ on: "goal_behind" })).toBeNull();
    expect(validateEvent({ on: "card_done" })).toBeNull();
  });
  it("an event that happened is the one a trigger waits for", () => {
    expect(eventMatches({ on: "message_word", detail: "تقرير" }, { kind: "message_word", detail: "تقرير اليوم" })).toBe(true);
    expect(eventMatches({ on: "message_word", detail: "تقرير" }, { kind: "message_word", detail: "اليوم تقرير" })).toBe(false);
    expect(eventMatches({ on: "task_ended", detail: "a-b" }, { kind: "task_ended", detail: "a-b" })).toBe(true);
    expect(eventMatches({ on: "task_ended", detail: "a-b" }, { kind: "task_ended", detail: "c-d" })).toBe(false);
    expect(eventMatches({ on: "goal_behind" }, { kind: "goal_behind", detail: "any" })).toBe(true);
    expect(eventMatches({ on: "goal_behind" }, { kind: "card_done" })).toBe(false);
    expect(eventRef("goal_behind", "orders:2026-11-30")).toBe("event:goal_behind:orders:2026-11-30");
  });
  it("a start node holds the event; a clock node does not", () => {
    expect(eventOfNode({ type: "trigger", slots: { on: "card_done" } })).toEqual({ on: "card_done" });
    expect(eventOfNode({ type: "trigger" })).toBeNull();
    expect(eventOfNode({ type: "step", slots: { on: "card_done" } })).toBeNull();
  });
});

describe("a draft with «لما …»", () => {
  const steps = [pieceStep("notify", { slots: { how: "برنّة" } })];
  const draft = (when: object) => emptyDraft({ name: "مهمة", assigneeKey: "claude", when: when as never, steps });
  it("is sound, has no clock, and holds the event on the start node", () => {
    const d = draft({ kind: "event", on: "goal_behind", detail: "orders" });
    expect(validateDraft(d, NOW).ok).toBe(true);
    const job = draftToJob(d, NOW);
    expect(job).toMatchObject({ kind: "manual", schedule: null, runsAt: null, scheduleText: "لما هدف تأخّر «orders»" });
    const start = job.graph.nodes.find((n) => n.type === "trigger")!;
    expect(start.slots).toEqual({ on: "goal_behind", detail: "orders" });
  });
  it("is refused when the event is not sound", () => {
    expect(validateDraft(draft({ kind: "event", on: "file_new" }), NOW)).toMatchObject({ ok: false });
  });
});

describe("«جرّبها»", () => {
  it("names where the event comes from and says «ناقصها ربط» when the connection is not made", () => {
    const start = { id: "start", type: "trigger", label: "لما …", permission: "green", slots: { on: "file_new", detail: "الفواتير" } } as never;
    const out = dryRun([start], {}, { names: {}, systems: [], rules: [], workflowKey: "j", connected: { drive: false } });
    expect(out[0]).toMatchObject({ how: "trigger", from: "مجلد على Google Drive" });
    expect(out[0]!.missing).toEqual(["ناقص مفتاح: ملف حساب جوجل — حطّه من الربط ← جوجل درايف (Service Account)"]);
    expect(dryRun([start], {}, { names: {}, systems: [], rules: [], workflowKey: "j", connected: { drive: true } })[0]!.missing).toEqual([]);
  });
});

describe("the site starts the job that waits", () => {
  const make = (key: string, slots: Record<string, string>, extra: object = {}) =>
    h.db.workflow.create({ data: { ...jobRow(key, ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "لما", slots }, { id: "a", type: "step", label: "x", permission: "green" }], edges: [{ from: "start", to: "a" }] }, kind: "manual", executor: "claude_mcp", assigneeKey: "claude", number: rows(h.db.workflow).length + 1, ...extra } });
  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.notices.length = 0;
    h.total = 7;
  });

  it("asks the job's agent once for an event, however many times it is fired", async () => {
    await make("j1", { on: "goal_behind", detail: "orders" });
    await make("j2", { on: "goal_behind", detail: "other" });
    expect((await fireEvent({ kind: "goal_behind", id: "orders:2026-11-30", detail: "orders" }, NOW)).started).toEqual(["j1"]);
    expect(rows(h.db.handoff)).toHaveLength(1);
    expect(rows(h.db.handoff)[0]).toMatchObject({ workflowKey: "j1", kind: "manual_run", runRef: "event:goal_behind:orders:2026-11-30", assignee: "claude" });
    // the request made the run (its reference is the event's): the same event again starts nothing
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ ref: "event:goal_behind:orders:2026-11-30", trigger: "event" });
    expect((await fireEvent({ kind: "goal_behind", id: "orders:2026-11-30", detail: "orders" }, NOW)).started).toEqual([]);
  });
  it("a job that is off or archived does not start; a clock job is not an event job", async () => {
    await make("off", { on: "card_done" }, { enabled: false });
    await make("gone", { on: "card_done" }, { archivedAt: NOW });
    await make("clock", {}, { kind: "recurring" });
    expect((await fireEvent({ kind: "card_done", id: "c1" }, NOW)).started).toEqual([]);
  });
  it("a job that waits for its own end is not started by it", async () => {
    await make("loop", { on: "task_ended", detail: "loop" });
    expect((await fireEvent({ kind: "task_ended", id: "r1", detail: "loop" }, NOW)).started).toEqual([]);
  });
  it("a task that ended starts the job that waits for it (the poll)", async () => {
    const src = await make("src-task", { on: "card_done" });
    await make("after", { on: "task_ended", detail: "src-task" });
    await h.db.workflowRun.create({ data: { workflowId: src.id, ref: "r1", status: "ok", startedAt: NOW, finishedAt: new Date(NOW.getTime() - 60_000), nodeStates: {} } });
    h.db.workflowRun.findMany = (async () => [{ ...rows(h.db.workflowRun)[0]!, workflow: { key: "src-task" } }]) as never;
    expect(await pollTaskEnded(NOW)).toBe(1);
    expect(rows(h.db.handoff)[0]).toMatchObject({ workflowKey: "after" });
  });
  it("a number past its limit starts the job once a day; missing or under the limit does not", async () => {
    await make("watch", { on: "number_crossed", detail: "set:costPerOrder > 6" });
    h.total = 5;
    expect(await pollNumbers(NOW)).toBe(0);
    h.total = null;
    expect(await pollNumbers(NOW)).toBe(0);
    h.total = 7;
    expect(await pollNumbers(NOW)).toBe(1);
    expect(rows(h.db.handoff)[0]).toMatchObject({ runRef: "event:number_crossed:watch:2026-11-30" });
  });
  it("a message that starts with the word starts the job", async () => {
    await make("report", { on: "message_word", detail: "تقرير" });
    expect((await fireEvent({ kind: "message_word", id: "u9", detail: "تقرير اليوم" }, NOW)).started).toEqual(["report"]);
    expect((await fireEvent({ kind: "message_word", id: "u10", detail: "شكراً" }, NOW)).started).toEqual([]);
  });
});

describe("the start piece on the job", () => {
  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  });
  it("«لما …» is written on the start node and the job loses its clock; taking it off clears them", async () => {
    await h.db.workflow.create({ data: { ...jobRow("j", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "كل يوم 09:30" }, { id: "a", type: "step", label: "x", permission: "green" }], edges: [{ from: "start", to: "a" }] }, kind: "recurring", schedule: "30 9 * * *", executor: "claude_mcp", assigneeKey: "claude", number: 1 } });
    await updateWorkflow("j", { event: { on: "goal_behind", detail: "orders" } }, { type: "user", id: "u" }, NOW);
    const wf = rows(h.db.workflow)[0]!;
    expect(wf).toMatchObject({ kind: "manual", schedule: null, scheduleText: "لما هدف تأخّر «orders»" });
    expect(wf.graph.nodes[0]).toMatchObject({ label: "لما هدف تأخّر «orders»", slots: { on: "goal_behind", detail: "orders" } });
    await updateWorkflow("j", { event: null, schedule: "30 9 * * *", scheduleText: "كل يوم 09:30", kind: "recurring" }, { type: "user", id: "u" }, NOW);
    expect(rows(h.db.workflow)[0]!.graph.nodes[0].slots).toBeUndefined();
    expect(rows(h.db.workflow)[0]).toMatchObject({ kind: "recurring", schedule: "30 9 * * *" });
    await expect(updateWorkflow("j", { event: { on: "file_new" } }, { type: "user", id: "u" }, NOW)).rejects.toThrow(/اسم المجلد/);
  });
});
void siteConfigFrom;
