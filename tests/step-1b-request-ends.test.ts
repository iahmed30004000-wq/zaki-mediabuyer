/**
 * v7 · 1-B — A REQUEST ENDS. The request a scheduled slot opened ends with the day of that slot (the task chooses), together with the run it held, by ONE function that both the page's sweep and the clock call and
 * that is safe to run twice. An ended request stays ended (the decision door refuses it as it refuses a decided one), a newer request for the same task and step closes the older, and a request that no slot opened is untouched.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ENDED_WORD, endOfRequest, dayEndOf, runsDailyOrMore } from "@/core/approval-end";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as { action: string; target: { id: string } }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/lib/changes-view", () => ({ loadChanges: async () => [] }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, target: { id: string }) => void h.audits.push({ action, target }) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false, delivery: "site_only" }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { runWatchdog } from "@/jobs/watchdog";
import { decideApproval, refreshApprovals, requestApproval } from "@/server/approvals";
import { endApprovalWithRun } from "@/server/approval-end";
import { loadInboxDone } from "@/server/inbox";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "approval" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0, ss = 0, day = 22) => new Date(Date.UTC(2026, 10, day, hh, mm, ss));
const OLD = new Date(Date.UTC(2026, 10, 1));
const SLOT = Z(7); // 10:00 Amman
const DAY_END = Z(21); // 00:00 Amman of the 23rd
const caller = { id: "u1", role: "OWNER" as const };
const ACTOR = { type: "agent" as const, id: "claude" };

const graph = { nodes: [{ id: "start", type: "trigger", label: "ب" }, { id: "g", type: "approval", label: "موافقة", executor: "claude_mcp" }, { id: "c", type: "step", label: "كمّل", executor: "claude_mcp" }], edges: [{ from: "start", to: "g" }, { from: "g", to: "c" }] };

async function addJob(key = "daily", extra: Record<string, unknown> = {}) {
  return h.db.workflow.create({ data: { ...jobRow(key, ["g"]), graph, schedule: "0 10 * * *", createdAt: OLD, ...extra } });
}
/** a run of a slot that waits on its decision, and the request it opened */
async function waitingRun(job: Record<string, any>, ref: string, slot: Date, trigger = "schedule", ask: Record<string, unknown> = {}) {
  await h.db.workflowRun.create({ data: { workflowId: job.id, ref, status: "waiting", trigger, source: "mcp", startedAt: slot, scheduledFor: trigger === "schedule" ? slot : null, nodeStates: { g: { status: "waiting", at: slot.toISOString() } } } });
  return requestApproval({ ref: `ask:${ref}`, title: "أنشر؟", why: "نص للفريق", urgency: "orange", workflow: job.key, run_ref: ref, node_id: "g", ...ask } as never, ACTOR, new Date(slot.getTime() + 60_000));
}
const run = (ref: string) => rows("workflowRun").find((r) => r.ref === ref)!;
const approval = (ref: string) => rows("approval").find((a) => a.ref === ref)!;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
  await h.db.actor.create({ data: { key: "claude", name: "Claude", lastSeenAt: Z(6) } });
  await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h", prefix: "mb_c", actorKey: "claude" } });
});

describe("when a request ends — pure", () => {
  it("the day is the site's own calendar day (Amman): a slot at 10:00 ends at 00:00 of the next Amman day, and a late-evening slot ends minutes later", () => {
    expect(dayEndOf(SLOT).toISOString()).toBe(DAY_END.toISOString());
    expect(dayEndOf(Z(20, 50)).toISOString()).toBe(DAY_END.toISOString()); // 23:50 Amman
    expect(dayEndOf(Z(21, 0)).toISOString()).toBe(Z(21, 0, 0, 23).toISOString()); // 00:00 Amman belongs to the NEW day
  });
  it("a task that runs every day or more often ends its request with its day; a rarer one has no end (the default)", () => {
    expect(endOfRequest({ schedule: "0 10 * * *", approvalEnds: null }, SLOT)).toEqual({ at: DAY_END, status: "ended_day" });
    expect(endOfRequest({ schedule: "*/30 * * * *", approvalEnds: null }, SLOT)?.status).toBe("ended_day");
    expect(endOfRequest({ schedule: "0 10 * * 0", approvalEnds: null }, SLOT)).toBeNull();
    expect(runsDailyOrMore("0 10 * * 0", SLOT)).toBe(false);
    expect(runsDailyOrMore("0 10 * * 1-5", SLOT)).toBe(true);
  });
  it("the owner's choice wins: never · his day on a rarer task (it reads «وقتها») · the next slot", () => {
    expect(endOfRequest({ schedule: "0 10 * * *", approvalEnds: "never" }, SLOT)).toBeNull();
    expect(endOfRequest({ schedule: "0 10 * * 0", approvalEnds: "day" }, SLOT)).toEqual({ at: DAY_END, status: "ended_time" });
    expect(endOfRequest({ schedule: "0 10 * * *", approvalEnds: "next_slot" }, SLOT)).toEqual({ at: Z(7, 0, 0, 23), status: "ended_time" });
    expect(endOfRequest({ schedule: null, approvalEnds: null }, SLOT)).toBeNull();
  });
});

describe("a request a slot opened has an end, and says what the run waits on", () => {
  it("it gets the end of its slot's day, and the step of the waiting run carries the owner's wait on the run itself", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    expect(approval("ask:r1").expiresAt.toISOString()).toBe(DAY_END.toISOString());
    expect(run("r1").nodeStates.g.status).toBe("approval");
  });
  it("a weekly task gets no end, until the owner says (empty is today's behaviour); his word on the task is used when it is there", async () => {
    const weekly = await addJob("weekly", { schedule: "0 10 * * 0" });
    await waitingRun(weekly, "w1", SLOT);
    expect(approval("ask:w1").expiresAt ?? null).toBeNull();
    const edited = await addJob("edited", { schedule: "0 10 * * 0", approvalEnds: "day" });
    await waitingRun(edited, "e1", SLOT);
    expect(approval("ask:e1").expiresAt.toISOString()).toBe(DAY_END.toISOString());
  });
  it("a request nobody's slot opened (a manual run, or none) gets no end from the task and keeps the one its caller gave", async () => {
    const wf = await addJob();
    await waitingRun(wf, "m1", SLOT, "manual");
    expect(approval("ask:m1").expiresAt ?? null).toBeNull();
    await requestApproval({ ref: "free", title: "رفع سقف", why: "x", urgency: "red", kind: "cap_raise", expires_in_min: 60 }, ACTOR, SLOT);
    expect(approval("free").expiresAt.toISOString()).toBe(Z(8).toISOString());
  });
});

describe("it ends on the edge of its day — with the run it held", () => {
  it("one second before the end it is still open and can be answered; at the end it is ended, the door refuses the press, and the run ended as skipped for that reason", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await refreshApprovals(Z(20, 59, 59));
    expect(approval("ask:r1").status).toBe("pending");
    expect(run("r1").status).toBe("waiting");
    // the press arrives from another tab just as the day ends
    await expect(decideApproval(approval("ask:r1").id, { action: "approve" }, caller, DAY_END)).rejects.toMatchObject({ status: 409, message: expect.stringContaining(ENDED_WORD.ended_day) });
    expect(approval("ask:r1").status).toBe("ended_day");
    expect(run("r1")).toMatchObject({ status: "skipped", endReason: "no_decision_day" });
    expect(run("r1").summary).toBe(ENDED_WORD.ended_day);
    expect(run("r1").nodeStates.g.status).toBe("skipped");
  });
  it("it is not «فاتت», «فشلت» or «انقطعت», nothing was published (no handoff to resume), and the owner was told nothing as a failure", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await refreshApprovals(DAY_END);
    expect(["missed", "failed", "lost"]).not.toContain(run("r1").status);
    expect(rows("handoff")).toHaveLength(0);
  });
  it("an ended request stays ended: every answer is refused as a decided one is", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await refreshApprovals(DAY_END);
    for (const action of ["approve", "reject", "postpone", "cancel"] as const) {
      await expect(decideApproval(approval("ask:r1").id, { action }, caller, Z(21, 5))).rejects.toMatchObject({ status: 409 });
    }
    expect(approval("ask:r1").status).toBe("ended_day");
    expect(run("r1").status).toBe("skipped");
  });
  it("a task that does not run every day reads «انتهى وقتها بلا قرار»", async () => {
    const wf = await addJob("rare", { schedule: "0 10 * * 0", approvalEnds: "day" });
    await waitingRun(wf, "r1", SLOT);
    await refreshApprovals(DAY_END);
    expect(approval("ask:r1").status).toBe("ended_time");
    expect(run("r1").summary).toBe(ENDED_WORD.ended_time);
  });
  it("a postponed request does not end while it sleeps", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await decideApproval(approval("ask:r1").id, { action: "postpone", until: "1h" }, caller, Z(20, 0));
    await refreshApprovals(Z(20, 30));
    expect(approval("ask:r1").status).toBe("postponed");
    expect(run("r1").status).toBe("waiting");
  });
});

describe("one function, two sweeps, safe twice", () => {
  it("the page reads first, the clock comes after: nothing is left to do, and the run is not left waiting for ever", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await refreshApprovals(Z(21, 0, 5));
    expect(run("r1").status).toBe("skipped");
    const tick = await runWatchdog(Z(21, 1));
    expect(tick.planned.expire_approval ?? 0).toBe(0);
    expect(run("r1")).toMatchObject({ status: "skipped", endReason: "no_decision_day" });
    expect(h.audits.filter((a) => a.action === "approval.end")).toHaveLength(1);
  });
  it("the clock first, the page after: the same", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    const tick = await runWatchdog(Z(21, 1));
    expect(tick.applied.expire_approval).toBe(1);
    expect(approval("ask:r1").status).toBe("ended_day");
    expect(run("r1")).toMatchObject({ status: "skipped", endReason: "no_decision_day" });
    expect((await refreshApprovals(Z(21, 2))).expired).toBe(0);
    expect(h.audits.filter((a) => a.action === "approval.end")).toHaveLength(1);
  });
  it("it is safe to run twice, even when an earlier pass ended the request and stopped before the run", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    // a pass that crashed after the request and before the run
    approval("ask:r1").status = "ended_day";
    expect(run("r1").status).toBe("waiting");
    expect(await endApprovalWithRun(approval("ask:r1").id, "time", Z(21, 1))).toBe("ended");
    expect(run("r1").status).toBe("skipped");
    expect(await endApprovalWithRun(approval("ask:r1").id, "time", Z(21, 2))).toBe("already");
    expect(await endApprovalWithRun("nope", "time", Z(21, 2))).toBe("none");
  });
  it("it never touches a request the owner has answered, and a request no slot opened only «expires», its run untouched", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await decideApproval(approval("ask:r1").id, { action: "approve" }, caller, Z(8));
    expect(await endApprovalWithRun(approval("ask:r1").id, "time", Z(21, 1))).toBe("already");
    expect(approval("ask:r1").status).toBe("approved");
    await waitingRun(wf, "m1", SLOT, "manual", { expires_in_min: 30 });
    await refreshApprovals(Z(9));
    expect(approval("ask:m1").status).toBe("expired");
    expect(run("m1").status).toBe("waiting");
  });
});

describe("one open request per task and step", () => {
  it("a newer request for the same task and step closes the older as «انتخطّت: إجا طلب أجدد», with the run it held", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await waitingRun(wf, "r2", Z(7, 0, 0, 23));
    expect(approval("ask:r1").status).toBe("superseded");
    expect(approval("ask:r1").decisionNote).toBe(ENDED_WORD.superseded);
    expect(run("r1")).toMatchObject({ status: "skipped", endReason: "superseded" });
    expect(approval("ask:r2").status).toBe("pending");
    expect(run("r2").status).toBe("waiting");
    await expect(decideApproval(approval("ask:r1").id, { action: "approve" }, caller, Z(8, 0, 0, 23))).rejects.toMatchObject({ status: 409 });
  });
  it("another task, another step, or a request no slot opened is not touched", async () => {
    const a = await addJob("a");
    const b = await addJob("b");
    await waitingRun(a, "ra", SLOT);
    await waitingRun(b, "rb", Z(7, 0, 0, 23));
    expect(approval("ask:ra").status).toBe("pending");
    await requestApproval({ ref: "cap", title: "رفع سقف", why: "x", urgency: "red", kind: "cap_raise" }, ACTOR, SLOT);
    await waitingRun(a, "ra2", Z(7, 0, 0, 23));
    expect(approval("cap").status).toBe("pending");
    expect(approval("ask:ra").status).toBe("superseded");
  });
});

describe("review fixes — the sweep ends only what is still due; a newer request closes only the same kind", () => {
  it("a request the owner postponed just before the clock applied is not ended by it (the sweep re-checks the row, not the snapshot)", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    const id = approval("ask:r1").id;
    // the owner postpones after the clock read the row but before it applied: expiry moved on, and it sleeps
    await h.db.approval.update({ where: { id }, data: { status: "postponed", postponedUntil: Z(23, 0, 0, 23), expiresAt: Z(21, 0, 0, 24) } });
    expect(await endApprovalWithRun(id, "time", DAY_END, undefined, { sweep: true })).toBe("already");
    expect(approval("ask:r1").status).toBe("postponed");
    expect(run("r1").status).toBe("waiting");
  });
  it("«slotOnly»: a request that no scheduled slot opened is never touched by the old-requests close", async () => {
    const wf = await addJob();
    await waitingRun(wf, "m1", SLOT, "manual");
    expect(await endApprovalWithRun(approval("ask:m1").id, "time", DAY_END, { type: "user", id: "u1" }, { slotOnly: true })).toBe("none");
    expect(approval("ask:m1").status).toBe("pending");
  });
  it("a newer request of ANOTHER kind for the same task and step does not close the older one", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await requestApproval({ ref: "money", title: "رفع سقف", why: "x", urgency: "red", kind: "cap_raise", workflow: wf.key, run_ref: "r2", node_id: "g" } as never, ACTOR, Z(8));
    expect(approval("ask:r1").status).toBe("pending");
  });

  it("a press that comes when the day has ended is refused even when the sweep has not reached that request yet (a backlog is ended a page at a time)", async () => {
    const wf = await addJob();
    for (let i = 0; i < 25; i++) await waitingRun(wf, `b${i}`, SLOT);
    await expect(decideApproval(approval("ask:b24").id, { action: "approve" }, caller, DAY_END)).rejects.toMatchObject({ status: 409 });
    expect(["ended_day"]).toContain(approval("ask:b24").status);
    expect(rows("approval").some((a) => a.status === "approved")).toBe(false);
  });
  it("a backlog larger than a page: the page ends 20, the clock ends the rest through the same function", async () => {
    const wf = await addJob();
    for (let i = 0; i < 25; i++) await waitingRun(wf, `c${i}`, SLOT);
    const page = await refreshApprovals(DAY_END);
    expect(page.expired).toBe(20);
    expect(rows("approval").filter((a) => a.status === "pending")).toHaveLength(5);
    await runWatchdog(DAY_END);
    expect(rows("approval").filter((a) => a.status === "pending")).toHaveLength(0);
    expect(rows("workflowRun").filter((r) => r.status === "skipped")).toHaveLength(25);
  });
  it("a request its caller gave a short life ends as before: expired, and its run is not touched", async () => {
    const wf = await addJob();
    await waitingRun(wf, "s1", SLOT, "schedule", { expires_in_min: 30 });
    await refreshApprovals(Z(8));
    expect(approval("ask:s1").status).toBe("expired");
    expect(run("s1").status).toBe("waiting");
  });
  it("a late run of an EARLIER slot never closes the request of a later one", async () => {
    const wf = await addJob();
    await waitingRun(wf, "late-slot", Z(11)); // the later slot asked first
    await waitingRun(wf, "early-slot", SLOT); // a late run of the earlier slot asks after
    expect(approval("ask:late-slot").status).toBe("pending");
    expect(approval("ask:early-slot").status).toBe("pending");
    await waitingRun(wf, "newest", Z(12));
    expect(approval("ask:late-slot").status).toBe("superseded");
    expect(approval("ask:early-slot").status).toBe("superseded");
  });
  it("the run refuses to end: the request goes back to what it was, so the next pass ends both — never a request ended with its run left waiting", async () => {
    const wf = await addJob();
    await waitingRun(wf, "x1", SLOT);
    const id = approval("ask:x1").id;
    const spy = vi.spyOn(h.db.workflowRun, "update").mockRejectedValueOnce(new Error("run refused"));
    await expect(endApprovalWithRun(id, "time", DAY_END, undefined, { sweep: true })).rejects.toThrow();
    spy.mockRestore();
    expect(approval("ask:x1").status).toBe("pending");
    expect(run("x1").status).toBe("waiting");
    expect(await endApprovalWithRun(id, "time", DAY_END, undefined, { sweep: true })).toBe("ended");
    expect(approval("ask:x1").status).toBe("ended_day");
    expect(run("x1").status).toBe("skipped");
  });
  it("the history says the ended word (never the raw status), and nobody's name is on it", async () => {
    const wf = await addJob();
    await waitingRun(wf, "h1", SLOT);
    await refreshApprovals(DAY_END);
    const done = (await loadInboxDone({ ...caller, demo: false } as never, {})).find((d) => d.id === `approval:${approval("ask:h1").id}`)!;
    expect(done.outcome).toBe(ENDED_WORD.ended_day);
    expect(done.by).toBe("الموقع");
  });
  it("a newer request opened by an agent never closes one the owner or the site opened (same task, step and kind)", async () => {
    const wf = await addJob();
    await waitingRun(wf, "r1", SLOT);
    await h.db.approval.update({ where: { id: approval("ask:r1").id }, data: { source: "user" } });
    await waitingRun(wf, "r2", Z(7, 0, 0, 23));
    expect(approval("ask:r1").status).toBe("pending");
    expect(run("r1").status).toBe("waiting");
  });
  it("one request that cannot end does not stop the page: the rest are still ended", async () => {
    await waitingRun(await addJob("t1"), "e1", SLOT);
    await waitingRun(await addJob("t2"), "e2", SLOT);
    const spy = vi.spyOn(h.db.approval, "updateMany").mockRejectedValueOnce(new Error("run refused"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const page = await refreshApprovals(Z(21, 0, 0, 24));
    spy.mockRestore();
    quiet.mockRestore();
    expect(page.expired).toBe(1);
    expect(rows("approval").filter((a) => a.status === "pending")).toHaveLength(1);
  });
  it("the owner's close of old requests skips one he put off that is still asleep", async () => {
    const wf = await addJob();
    await waitingRun(wf, "p1", SLOT);
    const id = approval("ask:p1").id;
    await h.db.approval.update({ where: { id }, data: { status: "postponed", postponedUntil: Z(23, 0, 0, 24) } });
    await endApprovalWithRun(id, "time", Z(21, 0, 0, 23), { type: "user", id: "u1" }, { slotOnly: true });
    expect(approval("ask:p1").status).toBe("postponed");
    expect(run("p1").status).toBe("waiting");
  });
  it("the day of a slot at 23:59 Amman ends at 00:00 of the next day", () => {
    expect(dayEndOf(Z(20, 59)).toISOString()).toBe(DAY_END.toISOString());
  });
});
