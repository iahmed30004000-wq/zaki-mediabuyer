/**
 * v7 · step 4-B (D248) — THE QUEUE «بالدور» and a slot on top of another. A slot of a task that bends whose doer is full (he holds as many whole runs as he can take) waits its turn: it is not late, nothing is «فاتت»,
 * it says «بالدور» with an end, and it is released when he has room. A task that must start on time keeps D130 (its fallback, else «فاتت»). Saving a time that lands on another task of the same doer warns BEFORE the save.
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
import { WAIT_WORDS, waitLine, waitWhy, waitingSummary } from "@/core/presence";
import { OVERLAP_DAYS, overlapMessage, overlapsOf, slotsAhead } from "@/core/slot-overlap";
import { runWordState, wordOf } from "@/core/state-word";
import { watchPlan, type WatchHandoff, type WatchJob, type WatchRun, type WatchSnapshot } from "@/core/watch-plan";
import { runWatchdog } from "@/jobs/watchdog";
import { SlotOverlap, updateWorkflow } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const Z = (hh: number, mm = 0, day = 22) => new Date(Date.UTC(2026, 10, day, hh, mm));

describe("pure: the wait «بالدور»", () => {
  const base = { slot: Z(7, 0), now: Z(7, 30), agent: true, lastSeenAt: Z(7, 5) as Date | null, hours: null, cut: false };
  it("a doer who is full makes the slot wait its turn, even though he was heard after it (he is awake: just busy)", () => {
    expect(waitWhy(base)).toBeNull();
    expect(waitWhy({ ...base, busy: true })).toBe("queue");
    expect(waitWhy({ ...base, busy: true, agent: false })).toBe("queue");
  });
  it("the laptop and a cut connection come first", () => {
    expect(waitWhy({ ...base, busy: true, laptop: true, lastSeenAt: Z(6, 0) })).toBe("laptop");
    expect(waitWhy({ ...base, busy: true, cut: true })).toBe("connection");
  });
  it("the words round-trip, and the engine's own line is not this wait", () => {
    expect(WAIT_WORDS.queue).toBe("بالدور");
    expect(waitingSummary("بالدور")).toBe("queue");
    expect(waitingSummary("بالدور — المنفّذ مشغول")).toBe("queue");
    expect(waitingSummary(waitLine("queue", { nextSlot: "11:00" }))).toBe("queue");
    expect(waitLine("queue", { clock: "07:00", nextSlot: "11:00" })).toBe("بالدور · لحد موعدها الجاي 11:00");
    expect(waitingSummary("بالدور عند المحرّك")).toBeNull();
    expect(runWordState("queued", null, "بالدور · لحد موعدها الجاي 11:00")).toBe("wait_queue");
    expect(wordOf("wait_queue").word).toBe("بالدور");
  });
});

describe("pure: the plan", () => {
  const job = (over: Partial<WatchJob> = {}): WatchJob => ({
    key: "hourly", kind: "recurring", schedule: "0 * * * *", runsAt: null, endsAt: null, graceMin: 15, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "site", maxRunMin: 90, createdAt: OLD, scheduleChangedAt: null, assigneeKey: "claude", agentLinked: true,
    agentWait: { lastSeenAt: Z(10, 20), hours: null }, flexible: true, doerConcurrency: 1,
    ...over,
  });
  const claimed = (key = "other", over: Partial<WatchHandoff> = {}): WatchHandoff => ({ id: `h-${key}`, workflowKey: key, runRef: `ref-${key}`, status: "claimed", expiresAt: null, leaseUntil: Z(11, 30), kind: "manual_run", assignee: "claude", ...over });
  const snap = (jobs: WatchJob[], handoffs: WatchHandoff[]): WatchSnapshot => ({ jobs, runs: [], handoffs, approvals: [], since: OLD });
  const types = (p: ReturnType<typeof watchPlan>) => p.map((a) => a.type);

  it("busy doer, task bends: the latest slot waits «بالدور»; the older ones are set aside with that reason; nothing is «فاتت»", () => {
    const plan = watchPlan(snap([job()], [claimed()]), Z(10, 30));
    expect(plan.filter((a) => a.type === "wait_slot")).toEqual([{ type: "wait_slot", jobKey: "hourly", slot: Z(10, 0).toISOString(), why: "queue" }]);
    expect(plan.filter((a) => a.type === "skip_slot").every((a) => a.type === "skip_slot" && a.why === "queue")).toBe(true);
    expect(types(plan)).not.toContain("miss");
    // a doer who is only busy is not «ساكت»
    expect(types(plan)).not.toContain("agent_silent");
  });
  it("room left (he takes two at once, holds one): as always, «فاتت»", () => {
    const plan = watchPlan(snap([job({ doerConcurrency: 2 })], [claimed()]), Z(10, 30));
    expect(types(plan)).toContain("miss");
    expect(types(plan)).not.toContain("wait_slot");
  });
  it("a task that must start on time is not made to wait for a turn (D130: fallback, else «فاتت»)", () => {
    const plan = watchPlan(snap([job({ flexible: false })], [claimed()]), Z(10, 30));
    expect(types(plan)).toContain("miss");
    expect(types(plan)).not.toContain("wait_slot");
  });
  it("only a WHOLE run held counts: a stuck step he unblocks on the way, a request not taken yet, or another doer's run do not fill him", () => {
    expect(types(watchPlan(snap([job()], [claimed("o", { kind: "needs_input" })]), Z(10, 30)))).toContain("miss");
    expect(types(watchPlan(snap([job()], [claimed("o", { status: "open" })]), Z(10, 30)))).toContain("miss");
    expect(types(watchPlan(snap([job()], [claimed("o", { assignee: "muse" })]), Z(10, 30)))).toContain("miss");
  });
  it("a task the doer wakes himself takes nothing from the queue: his late slot stays «فاتت»", () => {
    expect(types(watchPlan(snap([job({ wake: "self" })], [claimed()]), Z(10, 30)))).toContain("miss");
  });
  it("a task with no doer of its own (or the site's) goes to Claude's queue: Claude full = it waits", () => {
    expect(types(watchPlan(snap([job({ assigneeKey: null, agentWait: undefined })], [claimed()]), Z(10, 30)))).toContain("wait_slot");
    expect(types(watchPlan(snap([job({ assigneeKey: "site", agentWait: undefined })], [claimed()]), Z(10, 30)))).toContain("wait_slot");
  });
  it("he takes two at once: full only with two held", () => {
    const two = [claimed("o1"), claimed("o2")];
    expect(types(watchPlan(snap([job({ doerConcurrency: 2 })], two), Z(10, 30)))).toContain("wait_slot");
    expect(types(watchPlan(snap([job({ doerConcurrency: 2 })], [claimed("o1")]), Z(10, 30)))).not.toContain("wait_slot");
  });
  it("a claimed request whose lease ran out, or whose run ended, holds nobody", () => {
    expect(types(watchPlan(snap([job()], [claimed("o", { leaseUntil: Z(10, 0) })]), Z(10, 30)))).toContain("miss");
    const ended: WatchRun = { id: "r9", jobKey: "other", ref: "ref-other", status: "ok", trigger: "manual", scheduledFor: null, startedAt: Z(9, 0), heartbeatAt: null, updatedAt: Z(10, 0) };
    expect(types(watchPlan({ ...snap([job()], [claimed()]), runs: [ended] }, Z(10, 30)))).toContain("miss");
  });
  it("a request asked for by hand (no slot) keeps D130: not this wait", () => {
    const r: WatchRun = { id: "r1", jobKey: "hourly", ref: "manual-x", status: "queued", trigger: "manual", scheduledFor: null, startedAt: Z(10, 0), heartbeatAt: null, updatedAt: Z(10, 0), summary: "بالدور — المنفّذ مشغول" };
    const mine: WatchHandoff = { id: "mine", workflowKey: "hourly", runRef: "manual-x", status: "open", expiresAt: Z(16, 0), leaseUntil: null, kind: "manual_run", assignee: "claude" };
    const plan = watchPlan({ ...snap([job({ schedule: null, kind: "manual" })], [claimed(), mine]), runs: [r] }, Z(10, 30));
    expect(plan.some((a) => a.type === "hold_handoff")).toBe(false);
    // and D130's own line, read as a wait here only while the doer is full for a slot — with no slot it is released to «بانتظار»
    expect(plan.some((a) => a.type === "release_hold")).toBe(true);
  });
  it("the request that waits for its turn is held to the next slot instead of running out, and is released when he has room", () => {
    const r: WatchRun = { id: "r1", jobKey: "hourly", ref: "slot-x", status: "queued", trigger: "schedule", scheduledFor: Z(10, 0), startedAt: Z(10, 0), heartbeatAt: null, updatedAt: Z(10, 0), summary: "بالدور" };
    const mine: WatchHandoff = { id: "mine", workflowKey: "hourly", runRef: "slot-x", status: "open", expiresAt: Z(10, 33), leaseUntil: null, kind: "manual_run", assignee: "claude" };
    const held = watchPlan({ ...snap([job()], [claimed(), mine]), runs: [r] }, Z(10, 30));
    expect(held.some((a) => a.type === "hold_handoff" && a.id === "mine" && a.why === "queue")).toBe(true);
    expect(types(held)).not.toContain("expire_handoff");
    const free = watchPlan({ ...snap([job()], [mine]), runs: [r] }, Z(10, 30));
    expect(types(free)).toContain("release_hold");
  });
});

describe("the clock: a busy doer's slot waits its turn", () => {
  async function setSince(at: Date) {
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: at.toISOString() } } });
  }
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
    await setSince(OLD);
    await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", lastSeenAt: Z(10, 25), concurrency: 1 } });
    await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h-claude", prefix: "mb_claude", actorKey: "claude" } });
    await h.db.workflow.create({ data: { ...jobRow("hourly", ["read", "judge"]), schedule: "0 * * * *", wake: "site", assigneeKey: "claude", createdAt: OLD } });
    await h.db.workflow.create({ data: { ...jobRow("long", ["read"]), schedule: null, kind: "manual", assigneeKey: "claude", createdAt: OLD } });
    // Claude holds a whole run of another task
    await h.db.handoff.create({ data: { workflowKey: "long", runRef: "ref-long", kind: "manual_run", status: "claimed", assignee: "claude", title: "t", createdBy: "system:x", claimedBy: "Claude", claimedAt: Z(10, 5), leaseUntil: Z(12, 0) } });
  });

  it("he was heard a minute ago but is full: ONE request for the latest slot saying «بالدور», the older ones «انتخطّت», not one «فاتت»", async () => {
    const out = await runWatchdog(Z(10, 30));
    expect(out.errors).toEqual([]);
    expect(rows("workflowRun").filter((r) => r.status === "missed")).toHaveLength(0);
    const queued = rows("workflowRun").filter((r) => r.status === "queued");
    expect(queued).toHaveLength(1);
    expect(waitingSummary(queued[0]!.summary)).toBe("queue");
    expect(rows("handoff").filter((x) => x.status === "open" && x.workflowKey === "hourly")).toHaveLength(1);
    expect(rows("workflowRun").filter((r) => r.status === "skipped").every((r) => String(r.summary).startsWith("انتخطّت"))).toBe(true);
    expect(rows("notification").filter((n) => n.kind === "agent.silent")).toHaveLength(0);
  });
  it("he has room again: the request stops saying «بالدور»", async () => {
    await runWatchdog(Z(10, 30));
    await h.db.handoff.updateMany({ where: { workflowKey: "long" }, data: { status: "done" } });
    await runWatchdog(Z(10, 40));
    const r = rows("workflowRun").find((x) => x.status === "queued")!;
    expect(waitingSummary(r.summary)).toBeNull();
    expect(String(r.summary)).toContain("بانتظار");
  });
});

describe("pure: a slot on top of another", () => {
  const T = (over: Partial<Parameters<typeof overlapsOf>[0]> & { key: string }) => ({ name: over.key, schedule: "0 9 * * *", lengthMin: null as number | null, ...over });
  const now = Z(1, 0);
  it("the very same minute is on top; a different one is not, when nobody has a length", () => {
    expect(overlapsOf(T({ key: "a" }), [T({ key: "b" })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a" }), [T({ key: "b", schedule: "30 9 * * *" })], now)).toEqual([]);
  });
  it("a slot that starts inside the other's length is on top (either way round)", () => {
    expect(overlapsOf(T({ key: "a" }), [T({ key: "b", schedule: "30 9 * * *" })], now)).toEqual([]);
    expect(overlapsOf(T({ key: "a", lengthMin: 45 }), [T({ key: "b", schedule: "30 9 * * *" })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a" }), [T({ key: "b", schedule: "30 8 * * *", lengthMin: 45 })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a" }), [T({ key: "b", schedule: "30 8 * * *", lengthMin: 20 })], now)).toEqual([]);
  });
  it("itself is never on top of itself; days matter; a one-off counts; nothing scheduled = nothing", () => {
    expect(overlapsOf(T({ key: "a" }), [T({ key: "a" })], now)).toEqual([]);
    expect(overlapsOf(T({ key: "a", days: [] }), [T({ key: "b" })], now)).toEqual([]);
    const at = new Date(Z(1, 0).getTime() + 3_600_000).toISOString();
    expect(overlapsOf(T({ key: "a", schedule: null, runsAt: at }), [T({ key: "b", schedule: null, runsAt: at })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a", schedule: null }), [T({ key: "b" })], now)).toEqual([]);
    expect(slotsAhead({ schedule: "not a cron", runsAt: null }, now)).toEqual([]);
    expect(OVERLAP_DAYS).toBeGreaterThan(0);
  });
  it("a task that must start on time is told the truth; a doer who takes two at once has room for one more", () => {
    expect(overlapMessage([T({ key: "b", name: "ب" })], { flexible: false })).toContain("للبديل");
    expect(overlapMessage([T({ key: "b", name: "ب" })])).toContain("بالدور");
  });
  it("the end of one is not on top of the start of the next; a frequent task is looked at across the horizon, on its days", () => {
    expect(overlapsOf(T({ key: "a", lengthMin: 30 }), [T({ key: "b", schedule: "30 9 * * *" })], now)).toEqual([]);
    expect(overlapsOf(T({ key: "a", lengthMin: 31 }), [T({ key: "b", schedule: "30 9 * * *" })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a", schedule: "*/10 * * * *" }), [T({ key: "b", schedule: "0 9 * * *" })], now).map((x) => x.key)).toEqual(["b"]);
    expect(overlapsOf(T({ key: "a", schedule: "*/10 * * * *", days: [] }), [T({ key: "b", schedule: "0 9 * * *" })], now)).toEqual([]);
  });
  it("the sentence names them and does not call it a refusal", () => {
    const m = overlapMessage([T({ key: "b", name: "تقرير الصبح" })]);
    expect(m).toContain("«تقرير الصبح»");
    expect(m).toContain("بالدور");
  });
});

describe("the save: the owner is told before it lands on another slot of the same doer", () => {
  const owner = { type: "user" as const, id: "u1" };
  const save = (key: string, patch: Parameters<typeof updateWorkflow>[1], who: Parameters<typeof updateWorkflow>[2] = owner, warn = true) => updateWorkflow(key, patch, who, new Date(), { warnOverlap: warn });
  beforeEach(async () => {
    h.settings = {};
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: { ...jobRow("a", ["x"], { name: "المهمة أ" }), assigneeKey: "claude", schedule: "0 8 * * *", createdAt: OLD } });
    await h.db.workflow.create({ data: { ...jobRow("b", ["x"], { name: "المهمة ب" }), assigneeKey: "claude", schedule: "0 9 * * *", createdAt: OLD } });
    await h.db.workflow.create({ data: { ...jobRow("c", ["x"], { name: "المهمة ج" }), assigneeKey: "muse", schedule: "0 9 * * *", createdAt: OLD } });
  });
  const sched = (k: string) => rows("workflow").find((w) => w.key === k)!.schedule;

  it("the same minute as another task of the same doer: not saved, the sentence names it; saved with «احفظ رغم هيك»", async () => {
    await expect(save("a", { schedule: "0 9 * * *" })).rejects.toBeInstanceOf(SlotOverlap);
    expect(sched("a")).toBe("0 8 * * *");
    await save("a", { schedule: "0 9 * * *", overlapOk: true });
    expect(sched("a")).toBe("0 9 * * *");
  });
  it("the message names the other task; another doer's slot at the same minute is no overlap", async () => {
    await expect(save("a", { schedule: "0 9 * * *" })).rejects.toThrow(/المهمة ب/);
    await expect(save("a", { schedule: "0 9 * * *" })).rejects.not.toThrow(/المهمة ج/);
  });
  it("a time of its own is saved with no word; so is a change that is not about the time; a switched-off task is not on anything", async () => {
    await save("a", { schedule: "30 10 * * *" });
    expect(sched("a")).toBe("30 10 * * *");
    await save("b", { name: "اسم جديد" });
    await h.db.workflow.update({ where: { key: "b" }, data: { enabled: false } });
    await save("a", { schedule: "0 9 * * *" });
    expect(sched("a")).toBe("0 9 * * *");
  });
  it("its own measured length counts: a 90-minute task at 08:00 is on top of one at 09:00", async () => {
    await h.db.workflow.update({ where: { key: "a" }, data: { expectedMin: 90 } });
    await expect(save("a", { schedule: "0 8 * * *" })).rejects.toBeInstanceOf(SlotOverlap);
  });
  it("a doer who takes two at once is not warned for one on top; a task that must start on time is told it will not wait", async () => {
    await h.db.actor.create({ data: { key: "claude", name: "Claude", kind: "agent", concurrency: 2 } });
    await save("a", { schedule: "0 9 * * *" });
    expect(sched("a")).toBe("0 9 * * *");
    await h.db.actor.update({ where: { key: "claude" }, data: { concurrency: 1 } });
    await h.db.workflow.update({ where: { key: "a" }, data: { schedule: "0 8 * * *" } });
    await expect(save("a", { schedule: "0 9 * * *", flexible: false })).rejects.toThrow(/للبديل/);
  });
  it("switching a paused task back on is checked too", async () => {
    await h.db.workflow.update({ where: { key: "a" }, data: { enabled: false, schedule: "0 9 * * *" } });
    await expect(save("a", { enabled: true })).rejects.toBeInstanceOf(SlotOverlap);
  });
  it("the system and the agents are never held by it (only the owner's save is told)", async () => {
    await save("a", { schedule: "0 9 * * *" }, { type: "system", id: "x" });
    await h.db.workflow.update({ where: { key: "a" }, data: { schedule: "0 8 * * *" } });
    await save("a", { schedule: "0 9 * * *" }, owner, false);
    expect(sched("a")).toBe("0 9 * * *");
  });
});
