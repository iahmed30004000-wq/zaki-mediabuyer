/**
 * v7 · 1-B — the OLD REQUESTS (made before a request had an end, already past it) are listed on one home card and never closed by the deploy; «سكّرها كلها» closes exactly the listed ones in fixed batches (capability
 * checked on each, one log row each, never approves, never touches a request no slot opened); «خلّيها» stops the card listing them. And the morning note + the weekly counter line of what ended with no decision.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_BATCH, CLOSE_MAX, batchesOf, closable, remember } from "@/core/old-requests";
import { missedWeek } from "@/core/missed-week";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as { action: string; target: { id: string } }[], settings: new Map<string, unknown>() }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, target: { id: string }) => void h.audits.push({ action, target }) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false, delivery: "site_only" }) }));
vi.mock("@/server/settings", () => ({
  getSetting: async (k: string) => (h.settings.has(k) ? h.settings.get(k) : k === "approvals.old_kept" ? [] : k === "approvals.ended_told_at" ? null : k === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }),
  setSetting: async (k: string, v: unknown) => void h.settings.set(k, v),
}));

import { closeOldRequests, keepOldRequests, listOldRequests, loadEndedNote } from "@/server/old-requests";
import { requestApproval } from "@/server/approvals";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "approval"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, day = 22) => new Date(Date.UTC(2026, 10, day, hh));
const OLD = new Date(Date.UTC(2026, 10, 1));
const SLOT = Z(7);
const AFTER = Z(21, 23); // the day of the slot is over (00:00 Amman of the 24th is later: 22nd's end is the 23rd 00:00 Amman = 22nd 21:00Z)
const owner = { id: "u1", role: "OWNER" as const };
const viewer = { id: "u2", role: "VIEWER" as const };
const graph = { nodes: [{ id: "start", type: "trigger", label: "ب" }, { id: "g", type: "approval", label: "موافقة", executor: "claude_mcp" }], edges: [{ from: "start", to: "g" }] };

/** an OLD open request: a waiting slot run and a request with NO end (how it was made before this step) */
async function oldRequest(job: Record<string, any>, ref: string, over: Record<string, unknown> = {}, trigger = "schedule") {
  await h.db.workflowRun.create({ data: { workflowId: job.id, ref, status: "waiting", trigger, source: "mcp", startedAt: SLOT, scheduledFor: trigger === "schedule" ? SLOT : null, nodeStates: { g: { status: "approval", at: SLOT.toISOString() } } } });
  return h.db.approval.create({ data: { ref: `ask:${ref}`, title: "أنشر؟", why: "نص", urgency: "orange", kind: "task_step", status: "pending", workflowKey: job.key, runRef: ref, nodeId: "g", expiresAt: null, createdAt: Z(7), ...over } });
}
const approval = (ref: string) => rows("approval").find((a) => a.ref === ref)!;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  h.settings.clear();
});
const addJob = (key = "daily", extra: Record<string, unknown> = {}) => h.db.workflow.create({ data: { ...jobRow(key, ["g"]), graph, schedule: "0 10 * * *", createdAt: OLD, ...extra } });

describe("pure", () => {
  it("fixed batches, a cap per press, only what was in the list that was drawn, never a kept one", () => {
    expect(batchesOf([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    const list = Array.from({ length: CLOSE_MAX + 30 }, (_, i) => ({ id: `a${i}`, createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)) }));
    expect(closable(list, new Date(Date.UTC(2026, 11, 1)), []).length).toBe(CLOSE_MAX);
    expect(closable(list, new Date(Date.UTC(2026, 10, 1, 0, 4)), []).map((r) => r.id)).toEqual(["a0", "a1", "a2", "a3", "a4"]); // made after it was drawn: untouched
    expect(closable(list, new Date(Date.UTC(2026, 10, 1, 0, 4)), ["a1"]).map((r) => r.id)).toEqual(["a0", "a2", "a3", "a4"]);
    expect(remember(["a"], ["b", "a"])).toEqual(["a", "b"]);
    expect(CLOSE_BATCH).toBeGreaterThan(0);
  });
});

describe("the list", () => {
  it("lists the open slot requests with no end that are past the end the task gives them — and nothing else", async () => {
    const wf = await addJob();
    await oldRequest(wf, "past");
    await oldRequest(wf, "has-end", { expiresAt: Z(21) }); // it already has an end: the sweeps own it
    await oldRequest(wf, "manual", {}, "manual"); // no slot opened it
    await oldRequest(wf, "decided", { status: "approved" });
    await requestApproval({ ref: "free", title: "رفع سقف", why: "x", urgency: "red", kind: "cap_raise" } as never, { type: "agent", id: "claude" }, SLOT); // not tied to a slot
    const weekly = await addJob("weekly", { schedule: "0 10 * * 0" }); // a rarer task has no end by default
    await oldRequest(weekly, "weekly-open");
    const list = await listOldRequests(AFTER);
    expect(list.items.map((r) => approval("ask:past").id === r.id)).toEqual([true]);
    expect(list.count).toBe(1);
    expect(list.drawnAt).toEqual(AFTER);
  });
  it("on the day of the slot (before its end) nothing is old; it never lists a request while nothing is open (one thin read)", async () => {
    const wf = await addJob();
    await oldRequest(wf, "today");
    expect((await listOldRequests(Z(20, 22))).count).toBe(0);
    rows("approval").length = 0;
    expect((await listOldRequests(AFTER)).count).toBe(0);
  });
  it("a role that may not decide a request cannot keep it hidden for everyone", async () => {
    const wf = await addJob();
    await oldRequest(wf, "a");
    expect(await keepOldRequests(viewer, AFTER, AFTER)).toBe(0);
    expect((await listOldRequests(AFTER)).count).toBe(1);
  });
  it("what the owner kept is not listed again", async () => {
    const wf = await addJob();
    await oldRequest(wf, "a");
    await oldRequest(wf, "b");
    expect(await keepOldRequests(owner, AFTER, AFTER)).toBe(2);
    expect((await listOldRequests(AFTER)).count).toBe(0);
    expect(rows("approval").every((a) => a.status === "pending")).toBe(true); // kept = still open, as they were
  });
});

describe("the list agrees with the close", () => {
  it("a request the owner put off that is still asleep is neither listed nor closed; once it wakes it is both", async () => {
    const wf = await addJob();
    await oldRequest(wf, "asleep", { status: "postponed", postponedUntil: new Date(AFTER.getTime() + 3_600_000) });
    expect((await listOldRequests(AFTER)).count).toBe(0);
    expect((await listOldRequests(new Date(AFTER.getTime() + 2 * 3_600_000))).count).toBe(1);
  });
});

describe("«سكّرها كلها»", () => {
  it("closes the listed ones as ended (with their runs skipped), one log row each, and approves nothing", async () => {
    const wf = await addJob();
    for (const r of ["a", "b", "c"]) await oldRequest(wf, r);
    const out = await closeOldRequests(owner, AFTER, AFTER);
    expect(out).toEqual({ closed: 3, refused: 0, left: 0 });
    for (const r of ["a", "b", "c"]) {
      expect(approval(`ask:${r}`).status).toBe("ended_day");
      expect(rows("workflowRun").find((x) => x.ref === r)).toMatchObject({ status: "skipped", endReason: "no_decision_day" });
    }
    expect(h.audits.filter((a) => a.action === "approval.end")).toHaveLength(3);
    expect(rows("approval").some((a) => a.status === "approved")).toBe(false);
  });
  it("a second press finds nothing left; one that came after the list was drawn is not touched", async () => {
    const wf = await addJob();
    await oldRequest(wf, "a");
    await oldRequest(wf, "late", { createdAt: new Date(AFTER.getTime() + 1000) });
    expect((await closeOldRequests(owner, AFTER, new Date(AFTER.getTime() + 5000))).closed).toBe(1);
    expect(approval("ask:late").status).toBe("pending");
  });
  it("checks the capability of each request: a role that may not decide closes none", async () => {
    const wf = await addJob();
    await oldRequest(wf, "a");
    const out = await closeOldRequests(viewer, AFTER, AFTER);
    expect(out).toMatchObject({ closed: 0, refused: 1 });
    expect(approval("ask:a").status).toBe("pending");
  });
  it("never touches a request that no slot opened, even when asked about it directly", async () => {
    const wf = await addJob();
    await oldRequest(wf, "manual", {}, "manual");
    expect((await closeOldRequests(owner, AFTER, AFTER)).closed).toBe(0);
    expect(approval("ask:manual").status).toBe("pending");
  });
});

describe("what ended with no decision is told once, and counted on its own line", () => {
  const ended = (ref: string, at: Date, reason = "no_decision_day") => ({ workflowId: "w1", ref, status: "skipped", trigger: "schedule", source: "ui", startedAt: at, finishedAt: at, endReason: reason, nodeStates: {} });
  it("the morning note names the tasks, then not again once the owner closed it; a superseded request is not «no decision»", async () => {
    await h.db.workflow.create({ data: { id: "w1", ...jobRow("daily", ["g"]), name: "نشر الصبح", graph } });
    await h.db.workflowRun.create({ data: ended("r1", Z(21, 22)) });
    await h.db.workflowRun.create({ data: ended("r2", Z(21, 22), "superseded") });
    const note = await loadEndedNote(Z(22, 22));
    expect(note).toEqual({ count: 1, names: ["نشر الصبح"] });
    h.settings.set("approvals.ended_told_at", Z(22, 22).toISOString());
    expect(await loadEndedNote(Z(23, 22))).toBeNull();
  });
  it("the weekly counter carries it on its own line, apart from «فاتت»", () => {
    expect(missedWeek([], 3)).toEqual({ missed: 0, doneLater: 0, endedNoDecision: 3 });
    expect(missedWeek([{ jobKey: "a", status: "missed", scheduledFor: "2026-11-21T07:00:00Z" }], 2)).toEqual({ missed: 1, doneLater: 0, endedNoDecision: 2 });
  });
});
