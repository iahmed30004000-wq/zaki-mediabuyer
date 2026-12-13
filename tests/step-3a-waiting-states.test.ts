/**
 * v7 · step 3-A (D245): WAITING STATES INSTEAD OF FALSE FAILURES.
 *
 * A slot whose doer was not awake for it is not «فاتت»: it waits («مستنية الوكيل» / «مستنية الاتصال»). Only the latest keeps a request, the older ones read «انتخطّت» with the reason, there is ONE
 * notice about a silent agent (not one per slot), a request about to run out is held, an approval stops both clocks, a refused routine connection is one pause, and a waiting request does not keep
 * the screens on the fast pace. The pure rules first, then the clock end to end on the in-memory database.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { agentLamp, agentLine } from "@/core/agent-state";
import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { LIVE_POLL_MS, livePollMs, type LiveOut, type LiveRunOut } from "@/core/jobs-live";
import { AWAKE_WITHIN_MIN, asleepOf, inAsleepHours, presenceOf, waitLine, waitWhy, waitingSummary } from "@/core/presence";
import { cutNotice, cutOf, isRefusal, readAnswer } from "@/core/routine";
import { runSentence } from "@/core/run-state";
import { runWordState, wordOf } from "@/core/state-word";
import { SKIP_PER_PASS, silentKey, watchPlan, type WatchJob, type WatchRun, type WatchSnapshot } from "@/core/watch-plan";
import { runWatchdog } from "@/jobs/watchdog";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0, day = 22) => new Date(Date.UTC(2026, 10, day, hh, mm));
const OLD = new Date(Date.UTC(2026, 10, 1));

// ───────────────────────────── the pure rules ─────────────────────────────

describe("who is awake — pure", () => {
  const now = Z(10, 0);
  it("running · awake · silent, from what the site saw", () => {
    expect(presenceOf({ going: true, lastSeenAt: null, now })).toBe("running");
    expect(presenceOf({ going: false, lastSeenAt: new Date(now.getTime() - AWAKE_WITHIN_MIN * 60_000), now })).toBe("awake");
    expect(presenceOf({ going: false, lastSeenAt: new Date(now.getTime() - (AWAKE_WITHIN_MIN + 1) * 60_000), now })).toBe("silent");
    expect(presenceOf({ going: false, lastSeenAt: null, now })).toBe("silent");
  });

  it("asleep is the owner's mark and nothing else: only inside his hours, and an agent who speaks is awake", () => {
    // 22:00Z is 01:00 in Amman (UTC+3): inside 23:00 ← 07:00 (it crosses midnight)
    const night = Z(22, 0);
    const hours = { from: "23:00", to: "07:00" };
    expect(inAsleepHours(hours, night)).toBe(true);
    expect(inAsleepHours(hours, Z(10, 0))).toBe(false);
    expect(inAsleepHours({ from: "13:00", to: "15:00" }, Z(10, 30))).toBe(true);
    expect(inAsleepHours(null, night)).toBe(false);
    expect(presenceOf({ going: false, lastSeenAt: null, hours, now: night })).toBe("asleep");
    expect(presenceOf({ going: false, lastSeenAt: null, hours, now: Z(10, 0) })).toBe("silent");
    expect(presenceOf({ going: false, lastSeenAt: new Date(night.getTime() - 60_000), hours, now: night })).toBe("awake");
  });

  it("the hours ship EMPTY, and a bad row never makes anybody asleep", () => {
    expect(asleepOf(undefined)).toEqual({});
    expect(asleepOf({})).toEqual({});
    expect(asleepOf({ claude: { from: "23:00", to: "07:00" }, a: { from: "25:00", to: "07:00" }, b: { from: "07:00", to: "07:00" }, c: "x", d: null })).toEqual({ claude: { from: "23:00", to: "07:00" } });
  });

  it("the state extends the one that exists: the lamp and the line", () => {
    expect(agentLamp("asleep")).toBe("off");
    expect(agentLine({ state: "asleep", lastSeenAt: null, queued: 0, asleepUntil: "07:00" }, 0)).toBe("نايم لحد 07:00");
    expect(agentLine({ state: "asleep", lastSeenAt: null, queued: 2 }, 0)).toBe("نايم — عنده 2 بالانتظار");
    expect(agentLine({ state: "awake", lastSeenAt: null, queued: 0 }, 0)).toBe("صاحي");
  });
});

describe("is a slot waiting for its doer — pure", () => {
  const slot = Z(7, 0);
  const base = { slot, now: Z(7, 30), agent: true, lastSeenAt: null as Date | null, hours: null, cut: false };
  it("a doer not heard from since the slot: the slot waits; heard after it: «فاتت» keeps its one meaning", () => {
    expect(waitWhy({ ...base, lastSeenAt: Z(6, 0) })).toBe("agent");
    expect(waitWhy({ ...base, lastSeenAt: null })).toBe("agent");
    expect(waitWhy({ ...base, lastSeenAt: Z(7, 5) })).toBeNull();
    expect(waitWhy({ ...base, lastSeenAt: slot })).toBeNull();
  });
  it("a task with no agent to hear from (the site's own, an engine) never waits for one", () => {
    expect(waitWhy({ ...base, agent: false })).toBeNull();
  });
  it("inside his marked hours it is «asleep»; a cut connection comes first, for any doer", () => {
    expect(waitWhy({ ...base, hours: { from: "09:00", to: "12:00" }, lastSeenAt: Z(6, 0) })).toBe("asleep");
    expect(waitWhy({ ...base, cut: true, agent: false })).toBe("connection");
    expect(waitWhy({ ...base, cut: true, lastSeenAt: Z(7, 5) })).toBe("connection");
  });
  it("the line names what it waits on and its end", () => {
    expect(waitLine("agent", { nextSlot: "14:00" })).toBe("مستنية الوكيل · لحد موعدها الجاي 14:00");
    expect(waitLine("asleep", { clock: "07:00" })).toBe("مستنية الوكيل · الوكيل نايم لحد 07:00");
    expect(waitLine("connection")).toBe("مستنية الاتصال");
    expect(waitingSummary(waitLine("connection"))).toBe("connection");
    expect(waitingSummary(waitLine("agent", { nextSlot: "14:00" }))).toBe("agent");
    expect(waitingSummary("بانتظار Claude")).toBeNull();
    expect(waitingSummary(null)).toBeNull();
  });
});

const job = (over: Partial<WatchJob> = {}): WatchJob => ({
  key: "hourly", kind: "recurring", schedule: "0 * * * *", runsAt: null, endsAt: null, graceMin: 15, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "site", maxRunMin: 90, createdAt: OLD, scheduleChangedAt: null, assigneeKey: "claude", agentLinked: true,
  agentWait: { lastSeenAt: Z(3, 0), hours: null },
  ...over,
});
const snap = (jobs: WatchJob[], extra: Partial<WatchSnapshot> = {}): WatchSnapshot => ({ jobs, runs: [], handoffs: [], approvals: [], since: OLD, ...extra });
const run = (over: Partial<WatchRun>): WatchRun => ({ id: "r1", jobKey: "hourly", ref: "slot-x", status: "queued", trigger: "schedule", scheduledFor: Z(8, 0), startedAt: Z(8, 0), heartbeatAt: null, updatedAt: Z(8, 0), ...over });
const kinds = (plan: ReturnType<typeof watchPlan>) => plan.map((a) => a.type);

describe("the plan: a slot whose doer was not awake waits — pure", () => {
  const now = Z(10, 30);
  it("the latest waiting slot is asked for; the older ones are set aside with the reason; ONE notice about the agent; nothing is «فاتت»", () => {
    const plan = watchPlan(snap([job()]), now);
    // slots 05:00 … 10:00 (the floor is six hours back): five older ones and the latest
    expect(plan.filter((a) => a.type === "skip_slot")).toHaveLength(5);
    expect(plan.filter((a) => a.type === "skip_slot").every((a) => a.type === "skip_slot" && a.why === "agent")).toBe(true);
    expect(plan.filter((a) => a.type === "wait_slot")).toEqual([{ type: "wait_slot", jobKey: "hourly", slot: Z(10, 0).toISOString(), why: "agent" }]);
    expect(plan.filter((a) => a.type === "agent_silent")).toEqual([{ type: "agent_silent", agentKey: "claude", jobs: 1, since: Z(3, 0).toISOString() }]);
    expect(kinds(plan)).not.toContain("miss");
  });

  it("the latest slot still inside its grace is asked for the usual way (the routine is fired), and still waits", () => {
    const plan = watchPlan(snap([job()]), Z(10, 5));
    // grace is 15: 10:00 + 5 minutes is inside it. wait_slot above is for the late case; here the wake is the site's, so it is a `fire`
    expect(plan.some((a) => a.type === "fire" && a.slot === Z(10, 0).toISOString())).toBe(true);
    // a slot that has no `wait_slot` of its own on the same slot
    expect(plan.some((a) => a.type === "wait_slot" && a.slot === Z(10, 0).toISOString())).toBe(false);
  });

  it("a doer who was awake for the slot and did not take it: «فاتت», as always", () => {
    const awake = job({ agentWait: { lastSeenAt: Z(10, 3), hours: null } });
    const plan = watchPlan(snap([awake]), Z(10, 30));
    expect(kinds(plan)).toContain("miss");
    expect(kinds(plan)).not.toContain("skip_slot");
    expect(kinds(plan)).not.toContain("agent_silent");
  });

  it("a doer marked asleep: the slots wait the same way but nobody is told «ساكت»? he is (asleep is told in the state, the notice is for silence)", () => {
    const asleep = job({ agentWait: { lastSeenAt: Z(3, 0), hours: { from: "09:00", to: "14:00" } } });
    const plan = watchPlan(snap([asleep]), Z(10, 30));
    expect(plan.filter((a) => a.type === "wait_slot" || a.type === "skip_slot").every((a) => (a as { why: string }).why === "asleep")).toBe(true);
    expect(kinds(plan)).not.toContain("agent_silent");
  });

  it("a cut connection: the slots wait for the CONNECTION, and no agent is blamed", () => {
    const plan = watchPlan(snap([job({ routineCut: true, agentWait: { lastSeenAt: Z(10, 20), hours: null } })]), Z(10, 30));
    expect(plan.filter((a) => a.type === "wait_slot" || a.type === "skip_slot").every((a) => (a as { why: string }).why === "connection")).toBe(true);
    expect(kinds(plan)).not.toContain("agent_silent");
    expect(kinds(plan)).not.toContain("miss");
  });

  it("the notice is told once per spell: with its key already written, the plan does not ask again — and a NEW spell (a later word from him) is a new notice", () => {
    const j = job();
    const told = [silentKey("claude", Z(3, 0))];
    expect(kinds(watchPlan(snap([j], { toldSilent: told }), now))).not.toContain("agent_silent");
    const later = job({ agentWait: { lastSeenAt: Z(4, 0), hours: null } });
    expect(watchPlan(snap([later], { toldSilent: told }), now).filter((a) => a.type === "agent_silent")).toHaveLength(1);
  });


  it("a task that runs every few minutes writes at most a few set-aside rows per pass, and an agent who spoke minutes ago is not announced as silent", () => {
    const minutely = job({ schedule: "* * * * *", agentWait: { lastSeenAt: Z(3, 0), hours: null } });
    const plan = watchPlan(snap([minutely]), Z(10, 30));
    expect(plan.filter((a) => a.type === "skip_slot")).toHaveLength(SKIP_PER_PASS);
    expect(plan.filter((a) => a.type === "wait_slot" || a.type === "fire")).toHaveLength(1);
    const justSpoke = job({ agentWait: { lastSeenAt: Z(10, 20), hours: null } });
    const p2 = watchPlan(snap([justSpoke]), Z(10, 25));
    // his 10:00 slot has a word of his after it: «فاتت» is allowed, no waiting, no notice
    expect(kinds(p2)).not.toContain("agent_silent");
    const spokeBeforeSlot = job({ schedule: "30 * * * *", agentWait: { lastSeenAt: Z(10, 20), hours: null } });
    const p3 = watchPlan(snap([spokeBeforeSlot]), Z(10, 34));
    expect(p3.some((a) => a.type === "wait_slot" || a.type === "fire")).toBe(true);
    expect(kinds(p3)).not.toContain("agent_silent");
  });

  it("a task whose doer is the site itself is never made to wait for an agent", () => {
    const plan = watchPlan(snap([job({ agentWait: undefined })]), now);
    expect(kinds(plan)).toContain("miss");
    expect(kinds(plan)).not.toContain("skip_slot");
  });
});

describe("the plan: waiting requests do not pile up, and they do not run out — pure", () => {
  const now = Z(10, 5);
  const handoff = (id: string, ref: string, over: Record<string, unknown> = {}) => ({ id, workflowKey: "hourly", runRef: ref, status: "open", expiresAt: Z(10, 15), leaseUntil: null, ...over });

  it("an older waiting request closes the moment a newer slot is waiting — not when the doer is back", () => {
    const runs = [run({ id: "old", ref: "slot-8", scheduledFor: Z(8, 0) }), run({ id: "new", ref: "slot-10", scheduledFor: Z(10, 0), startedAt: Z(10, 0) })];
    const plan = watchPlan(snap([job()], { runs, handoffs: [handoff("h8", "slot-8", { expiresAt: Z(11, 0) }), handoff("h10", "slot-10", { expiresAt: Z(11, 0) })] }), now);
    expect(plan.filter((a) => a.type === "skip_waiting").map((a) => (a as { runId: string }).runId).sort()).toEqual(["old"]);
  });

  it("a waiting request about to run out is HELD to the task's next slot: it does not end as «فاتت»", () => {
    const plan = watchPlan(snap([job()], { runs: [run({ id: "r10", ref: "slot-10", scheduledFor: Z(10, 0) })], handoffs: [handoff("h10", "slot-10", { expiresAt: Z(10, 8) })] }), now);
    expect(plan.filter((a) => a.type === "hold_handoff")).toEqual([{ type: "hold_handoff", id: "h10", why: "agent", until: Z(11, 15).toISOString() }]);
    expect(kinds(plan)).not.toContain("expire_handoff");
  });

  it("one that has no next slot (a one-off) waits for its doer: no end", () => {
    const once = job({ kind: "once", schedule: null, runsAt: Z(10, 0) });
    const plan = watchPlan(snap([once], { runs: [run({ id: "r1", ref: "slot-10", scheduledFor: Z(10, 0) })], handoffs: [handoff("h1", "slot-10", { expiresAt: Z(10, 8) })] }), now);
    expect(plan.filter((a) => a.type === "hold_handoff")).toEqual([{ type: "hold_handoff", id: "h1", why: "agent", until: null }]);
  });

  it("an idle agent the site wakes (not heard for hours) is NOT announced as silent at the slot that wakes him: only a slot past its grace counts", () => {
    const idle = job({ agentWait: { lastSeenAt: Z(7, 0), hours: null } });
    const p = watchPlan(snap([idle]), Z(10, 5));
    // the 10:00 slot is inside its grace: it is fired for (the routine wakes him), and the older ones wait — but nobody says «ساكت» for the one he is being woken for
    expect(p.some((a) => a.type === "fire")).toBe(true);
    expect(kinds(watchPlan(snap([job({ schedule: "0 13 * * *", agentWait: { lastSeenAt: Z(7, 0), hours: null } })]), Z(10, 5)))).not.toContain("agent_silent");
    // once the slot is past its grace and nobody answered, he is silent
    expect(kinds(watchPlan(snap([job({ schedule: "0 13 * * *", agentWait: { lastSeenAt: Z(7, 0), hours: null } })]), Z(10, 30)))).toContain("agent_silent");
  });

  it("a task that must start on time and names a fallback doer is not held: its request goes to the fallback when it runs out (D130)", () => {
    const j = job({ fallbackOnExpiry: true });
    const p = watchPlan(snap([j], { runs: [run({ id: "r10", ref: "slot-10", scheduledFor: Z(10, 0) })], handoffs: [handoff("h10", "slot-10", { expiresAt: Z(10, 4) })] }), Z(10, 5));
    expect(kinds(p)).toContain("expire_handoff");
    expect(kinds(p)).not.toContain("hold_handoff");
  });

  it("a request held with no end is given its usual end when its doer is back, whatever its run's line says now", () => {
    const back = job({ agentWait: { lastSeenAt: Z(10, 3), hours: null }, kind: "once", schedule: null, runsAt: Z(10, 0) });
    const p = watchPlan(snap([back], { runs: [run({ id: "r1", ref: "slot-10", scheduledFor: Z(10, 0), summary: "بانتظار Claude" })], handoffs: [handoff("h1", "slot-10", { expiresAt: null })] }), Z(10, 5));
    expect(p.filter((a) => a.type === "release_hold")).toEqual([{ type: "release_hold", runId: "r1" }]);
  });

  it("a request whose doer was awake for it still runs out: that is «فاتت»", () => {
    const awake = job({ agentWait: { lastSeenAt: Z(10, 2), hours: null } });
    const plan = watchPlan(snap([awake], { runs: [run({ id: "r10", ref: "slot-10", scheduledFor: Z(10, 0) })], handoffs: [handoff("h10", "slot-10", { expiresAt: Z(10, 4) })] }), now);
    expect(kinds(plan)).toContain("expire_handoff");
    expect(kinds(plan)).not.toContain("hold_handoff");
  });

  it("the doer is back: the request stops saying it waits", () => {
    const back = job({ agentWait: { lastSeenAt: Z(10, 3), hours: null } });
    const plan = watchPlan(snap([back], { runs: [run({ id: "r10", ref: "slot-10", scheduledFor: Z(10, 0), summary: waitLine("agent", { nextSlot: "14:00" }) })] }), now);
    expect(plan.filter((a) => a.type === "release_hold")).toEqual([{ type: "release_hold", runId: "r10" }]);
  });

  it("a waiting request is not «واقفة»: no stuck notice for a doer who was not awake", () => {
    const plan = watchPlan(snap([job()], { runs: [run({ id: "r10", ref: "slot-10", scheduledFor: Z(9, 0), startedAt: Z(9, 0) })] }), now);
    expect(kinds(plan)).not.toContain("stuck");
  });

  it("an approval stops BOTH clocks: its request neither runs out nor reopens, and its run is never «انقطعت»", () => {
    const waitsOnOwner = true;
    const runs = [run({ id: "ask", ref: "ask-1", status: "waiting", waitsOnOwner, updatedAt: Z(8, 0), scheduledFor: null }), run({ id: "ask2", ref: "ask-2", status: "waiting", waitsOnOwner, updatedAt: Z(8, 0), scheduledFor: null })];
    const handoffs = [handoff("hx", "ask-1", { expiresAt: Z(9, 0) }), handoff("hy", "ask-2", { status: "claimed", expiresAt: null, leaseUntil: Z(8, 0) })];
    const plan = watchPlan(snap([job({ agentWait: { lastSeenAt: Z(10, 4), hours: null } })], { runs, handoffs }), now);
    expect(kinds(plan)).not.toContain("expire_handoff");
    expect(kinds(plan)).not.toContain("reopen_handoff");
    // (only a run that really says `waiting` is exempt: a run still marked running, whatever its steps claim, is judged by its silence as before)
    // the owner is told in the hourly digest, once (step 1-B's rule)
    expect(kinds(plan)).toContain("owner_wait");
  });
});

// ───────────────────────────── the words, the sentence, the pace ─────────────────────────────

describe("every state says why — pure", () => {
  it("a waiting request reads «مستنية الوكيل» or «مستنية الاتصال» with its end; a set-aside slot reads «انتخطّت» with the reason", () => {
    expect(runWordState("queued", null, waitLine("agent", { nextSlot: "14:00" }))).toBe("wait_agent");
    expect(runWordState("queued", null, waitLine("connection"))).toBe("wait_link");
    expect(runWordState("queued", null, "بانتظار Claude")).toBe("queued");
    expect(wordOf("wait_agent").word).toBe("مستنية الوكيل");
    expect(wordOf("wait_link").word).toBe("مستنية الاتصال");
    const job = { graph: { nodes: [], edges: [] } as never, assigneeName: "Claude" };
    const view = { status: "queued", startedAt: Z(8, 0).toISOString(), scheduledFor: Z(8, 0).toISOString(), heartbeatAt: null, finishedAt: null, nodeStates: {} };
    expect(runSentence(job, { ...view, summary: waitLine("agent", { nextSlot: "14:00" }), endReason: null } as never, Z(9, 0))).toBe("مستنية الوكيل · لحد موعدها الجاي 14:00");
    expect(runSentence(job, { ...view, status: "skipped", summary: "انتخطّت: الوكيل كان نايم ولما رجع كان في موعد أحدث", endReason: "skipped_waiting" } as never, Z(9, 0))).toBe("انتخطّت: الوكيل كان نايم ولما رجع كان في موعد أحدث");
    // a skip by the owner keeps his own words
    expect(runSentence(job, { ...view, status: "skipped", summary: null, endReason: "owner_skipped" } as never, Z(9, 0))).toBe("تخطّيتها");
  });
});

describe("a waiting slot is idle for the pace — pure", () => {
  const live = (runs: Partial<LiveRunOut>[]): LiveOut => ({ at: "x", agents: [], queue: [], runs: runs.map((r) => ({ id: "r", jobKey: "j", jobNumber: null, jobName: "j", status: "queued", lamp: "wait", scheduledFor: null, startedAt: "x", heartbeatAt: null, sentence: "", holding: false, steps: [], ...r }) as LiveRunOut) });
  it("only waiting slots: the slow pace; one going run among them: the fast pace", () => {
    expect(livePollMs(live([{ holding: true }, { holding: true }]))).toBe(LIVE_POLL_MS.idle);
    expect(livePollMs(live([{ holding: true }, { status: "running", holding: false }]))).toBe(LIVE_POLL_MS.busy);
    expect(livePollMs(live([]))).toBe(LIVE_POLL_MS.idle);
  });
});

describe("a refused connection — pure", () => {
  it("only an answer that sending again cannot change is a refusal", () => {
    expect(isRefusal(readAnswer(401, null, null, 1))).toBe(true);
    expect(isRefusal(readAnswer(404, null, null, 1))).toBe(true);
    expect(isRefusal(readAnswer(429, null, null, 4))).toBe(false);
    expect(isRefusal(readAnswer(503, null, null, 4))).toBe(false);
    expect(isRefusal(readAnswer(200, {}, null, 1))).toBe(false);
    expect(isRefusal(readAnswer(null, null, null, 1))).toBe(false);
  });
  it("the cut is read safely, and its notice is one per cut with the link to the fix", () => {
    expect(cutOf(null)).toBeNull();
    expect(cutOf({ at: "nope", fp: "x" })).toBeNull();
    const c = cutOf({ at: "2026-11-22T10:00:00.000Z", status: 401, note: "رفض", fp: "abc" })!;
    const n = cutNotice(c);
    expect(n).toMatchObject({ kind: "routine.cut", href: "/settings/connections", key: "routine.cut:2026-11-22T10:00:00.000Z" });
    expect(n.title.length).toBeLessThanOrEqual(45);
    expect(n.body.length).toBeLessThanOrEqual(200);
  });
});

// ───────────────────────────── the clock, end to end ─────────────────────────────

async function setSince(at: Date) {
  await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: at.toISOString() } } });
}
async function addJob(key: string, extra: Record<string, unknown> = {}) {
  return h.db.workflow.create({ data: { ...jobRow(key, ["read", "judge"]), schedule: "0 * * * *", wake: "site", createdAt: OLD, ...extra } });
}

describe("the watchdog with a silent agent", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
    await setSince(OLD);
    // Claude is connected (a token that was used), and his last word was three hours before the first slot below
    await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", lastSeenAt: Z(3, 0) } });
    await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h-claude", prefix: "mb_claude", actorKey: "claude" } });
  });

  it("an hour-by-hour task while Claude is silent: ONE request for the latest slot, the older ones «انتخطّت» with the reason, ONE notice about Claude — and not one «فاتت»", async () => {
    await addJob("hourly");
    const first = await runWatchdog(Z(10, 20));
    expect(first.errors).toEqual([]);
    const all = rows("workflowRun");
    expect(all.filter((r) => r.status === "missed")).toHaveLength(0);
    // the older slots: set aside with the reason, no request each
    const skipped = all.filter((r) => r.status === "skipped");
    expect(skipped.length).toBeGreaterThanOrEqual(4);
    expect(skipped.every((r) => r.endReason === "skipped_waiting" && String(r.summary).startsWith("انتخطّت"))).toBe(true);
    // the latest: ONE open request, and its run says what it waits on
    const open = rows("handoff").filter((x) => x.status === "open");
    expect(open).toHaveLength(1);
    const latest = all.find((r) => r.status === "queued")!;
    expect(latest.ref).toBe(`slot-${Z(10, 0).toISOString()}`);
    expect(waitingSummary(latest.summary)).toBe("agent");
    // the notices: ONE about the agent, none per slot
    const notes = rows("notification");
    expect(notes.filter((n) => n.kind === "agent.silent")).toHaveLength(1);
    expect(notes.filter((n) => n.kind === "agent.silent")[0]!.key).toBe(silentKey("claude", Z(3, 0)));
    expect(notes.filter((n) => String(n.key).startsWith("run.missed"))).toHaveLength(0);

    // a second pass and a third write nothing more: the same state, the same notice
    const before = [rows("workflowRun").length, rows("handoff").length, rows("notification").length];
    await runWatchdog(Z(10, 21));
    await runWatchdog(Z(10, 40));
    expect([rows("workflowRun").length, rows("handoff").length, rows("notification").length]).toEqual(before);
  });

  it("the next slot while he is still silent: the older waiting request closes AT ONCE as «انتخطّت», the new one is the only open request", async () => {
    await addJob("hourly");
    await runWatchdog(Z(10, 20));
    await runWatchdog(Z(11, 5));
    const open = rows("handoff").filter((x) => x.status === "open");
    expect(open).toHaveLength(1);
    expect(open[0]!.runRef).toBe(`slot-${Z(11, 0).toISOString()}`);
    const ten = rows("workflowRun").find((r) => r.ref === `slot-${Z(10, 0).toISOString()}`)!;
    expect(ten).toMatchObject({ status: "skipped", endReason: "skipped_waiting" });
    expect(rows("notification").filter((n) => n.kind === "agent.silent")).toHaveLength(1);
  });

  it("a request about to run out is held to the next slot and says so; the day the agent comes back it stops saying it waits", async () => {
    await addJob("hourly");
    await runWatchdog(Z(10, 20));
    // the request of 10:00 would have run out at 10:15 + … : by 10:25 it was held to the next slot (11:00 on the clock, 14:00 in Amman)
    const req = rows("handoff").find((x) => x.status === "open")!;
    expect(req.expiresAt.getTime()).toBeGreaterThanOrEqual(Z(11, 0).getTime());
    // (the next slot's own end: slot + grace)
    const latest = rows("workflowRun").find((r) => r.status === "queued")!;
    expect(latest.summary).toContain("لحد موعدها الجاي");

    // Claude speaks again: the request is his to take, the run reads «بانتظار …» again
    await h.db.actor.updateMany({ where: { key: "claude" }, data: { lastSeenAt: Z(10, 45) } });
    await runWatchdog(Z(10, 46));
    expect(rows("workflowRun").find((r) => r.status === "queued")!.summary).toMatch(/^بانتظار/);
  });

  it("the agent is awake for the slot and does not take it: «فاتت», one row, as it always was", async () => {
    await addJob("hourly");
    await h.db.actor.updateMany({ where: { key: "claude" }, data: { lastSeenAt: Z(10, 10) } });
    await runWatchdog(Z(10, 30));
    expect(rows("workflowRun").filter((r) => r.ref === `slot-${Z(10, 0).toISOString()}`)[0]).toBeTruthy();
    expect(rows("notification").filter((n) => n.kind === "agent.silent")).toHaveLength(0);
  });

  it("a cut connection: Claude's task waits for the CONNECTION (no «فاتت», no failed run per slot)", async () => {
    await addJob("hourly");
    await h.db.actor.updateMany({ where: { key: "claude" }, data: { lastSeenAt: Z(10, 10) } });
    await h.db.setting.create({ data: { key: "routine.cut", value: { at: Z(9, 0).toISOString(), status: 401, note: "رفض", fp: "abc" } } });
    await runWatchdog(Z(10, 30));
    expect(rows("workflowRun").filter((r) => r.status === "missed" || r.status === "failed")).toHaveLength(0);
    const waiting = rows("workflowRun").find((r) => r.status === "queued");
    expect(waitingSummary(waiting?.summary)).toBe("connection");
  });

  it("the owner's hours: an agent inside them is «نايم» — his slots wait («مستنية الوكيل»), and nobody is told he is silent", async () => {
    await addJob("hourly");
    // 10:00Z is 13:00 in Amman: inside 12:00 ← 16:00
    await h.db.setting.create({ data: { key: "agents.asleep_hours", value: { claude: { from: "12:00", to: "16:00" } } } });
    await runWatchdog(Z(10, 20));
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(0);
    expect(rows("workflowRun").find((r) => r.status === "queued")!.summary).toContain("نايم");
    expect(rows("notification").filter((n) => n.kind === "agent.silent")).toHaveLength(0);
  });
});
