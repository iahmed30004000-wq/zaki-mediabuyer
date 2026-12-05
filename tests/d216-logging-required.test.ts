/**
 * D216 · «التسجيل إلزامي»: what the site does when a doer does not log. (1) a slot nobody logged → the doer is asked, once per slot; (2) a run that ended `ok` with a step done and nothing to show → the step is marked «بلا دليل» and ONE request waits for the proof;
 * (3) the reply to an `ok` run names the steps that were never sent; (4) `/api/health` counts the missed slots next to green and grey. The record is never refused.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleRpc } from "@/core/mcp-rpc";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async () => undefined }));
vi.mock("@/server/auth", () => ({ HttpError: class extends Error {} }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (key: string) => (key === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { LOG_ASK_DEFAULT_MIN, asksForLog, logAskAfterMin, watchPlan, type WatchJob, type WatchSnapshot } from "@/core/watch-plan";
import { countProof } from "@/core/proof-count";
import { isNoProof, NO_PROOF } from "@/core/run-state";
import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { runWatchdog } from "@/jobs/watchdog";
import { TOOLS, SERVER_INSTRUCTIONS, type McpCtx } from "@/server/mcp/tools";
import { agentStepIds, logAskTitle, missingStepsSentence, neverSentIds, noProofIds, proofAskTitle } from "@/server/log-rule";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "handoff" | "notification" | "setting" | "actor" | "apiToken"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));
const OLD = new Date(Date.UTC(2026, 10, 1));
const SLOT = "2026-11-22T07:00:00.000Z";
const at = "2026-01-01T00:00:00Z";

const wjob = (key: string, over: Partial<WatchJob> = {}): WatchJob => ({ key, kind: "recurring", schedule: "0 10 * * *", runsAt: null, endsAt: null, graceMin: 15, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "self", maxRunMin: 90, createdAt: OLD, scheduleChangedAt: null, assigneeKey: "muse", ...over });
const snap = (over: Partial<WatchSnapshot> = {}): WatchSnapshot => ({ jobs: [], runs: [], handoffs: [], approvals: [], since: OLD, ...over });

describe("1 · a slot nobody logged: the doer is asked (pure plan)", () => {
  it("Muse's task is asked at the slot + its expected minutes (30 when none), never before, and never written «فاتت» by the plan", () => {
    expect(LOG_ASK_DEFAULT_MIN).toBe(30);
    const j = [wjob("muse-girls-orders-followup")];
    expect(watchPlan(snap({ jobs: j }), Z(7, 16))).toEqual([]); // past the grace, still inside the 30
    expect(watchPlan(snap({ jobs: j }), Z(7, 30))).toEqual([]); // exactly 30: not yet
    expect(watchPlan(snap({ jobs: j }), Z(7, 31))).toEqual([{ type: "ask_log", jobKey: "muse-girls-orders-followup", slot: SLOT }]);
    expect(watchPlan(snap({ jobs: j }), Z(9, 0)).map((a) => a.type)).toEqual(["ask_log"]);
  });
  it("the task's own expected minutes decide", () => {
    expect(logAskAfterMin({ expectedMin: 45 })).toBe(45);
    expect(logAskAfterMin({ expectedMin: null })).toBe(30);
    const j = [wjob("m", { expectedMin: 60 })];
    expect(watchPlan(snap({ jobs: j }), Z(8, 0))).toEqual([]);
    expect(watchPlan(snap({ jobs: j }), Z(8, 1))).toHaveLength(1);
  });
  it("a run that answers the slot (the queued one the request holds, or a logged one) means nothing is asked", () => {
    const r = { id: "r1", jobKey: "m", ref: `slot-${SLOT}`, status: "queued", trigger: "schedule", scheduledFor: new Date(SLOT), startedAt: new Date(SLOT), heartbeatAt: null, updatedAt: Z(7, 31) };
    expect(watchPlan(snap({ jobs: [wjob("m")], runs: [r] }), Z(7, 40)).map((a) => a.type)).not.toContain("ask_log");
  });
  it("only a doer that wakes itself is asked: another agent's task is missed as before, and the site's own wake is fired", () => {
    expect(asksForLog({ assigneeKey: "muse", wake: "self" })).toBe(true);
    expect(asksForLog({ assigneeKey: "muse", wake: "site" })).toBe(false);
    expect(asksForLog({ assigneeKey: "claude", wake: "self" })).toBe(false);
    expect(watchPlan(snap({ jobs: [wjob("c", { assigneeKey: "claude" })] }), Z(7, 31))).toEqual([{ type: "miss", jobKey: "c", slot: SLOT }]);
  });
});

describe("1 · the worker opens the request and tells Muse — once per slot", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
    await h.db.actor.create({ data: { key: "muse", name: "ميوز", lastSeenAt: new Date("2026-11-21T00:00:00Z") } });
    await h.db.apiToken.create({ data: { name: "muse", tokenHash: "h-muse", prefix: "mb_muse", actorKey: "muse" } });
    await h.db.workflow.create({ data: { ...jobRow("muse-girls-orders-followup", ["read", "send"], { assigneeKey: "muse" }), schedule: "0 10 * * *", createdAt: OLD } });
  });

  it("opens ONE request «سجّل تشغيلة …» for Muse, holds the slot with a queued run, notifies Muse, and a second pass does nothing", async () => {
    expect((await runWatchdog(Z(7, 20))).planned).toEqual({});
    const first = await runWatchdog(Z(7, 31));
    expect(first.planned).toEqual({ ask_log: 1 });
    expect(first.applied).toEqual({ ask_log: 1 });
    expect(rows("handoff")).toHaveLength(1);
    expect(rows("handoff")[0]).toMatchObject({ workflowKey: "muse-girls-orders-followup", kind: "manual_run", assignee: "muse", runRef: `slot-${SLOT}`, status: "open" });
    expect(rows("handoff")[0]!.title).toBe(logAskTitle("مهمة muse-girls-orders-followup", "10:00"));
    expect(rows("handoff")[0]!.title).toContain("سجّل تشغيلة");
    expect(rows("workflowRun")).toHaveLength(1);
    expect(rows("workflowRun")[0]).toMatchObject({ ref: `slot-${SLOT}`, status: "queued" });
    const told = rows("notification").filter((n) => n.audience === "muse");
    expect(told).toHaveLength(1);
    expect(told[0]!.title).toContain("سجّل تشغيلة");
    // it is to be taken from the moment it was asked (30 minutes for Muse), not from the slot — so it is not already over
    expect(rows("handoff")[0]!.expiresAt.getTime()).toBe(Z(8, 1).getTime());
    const second = await runWatchdog(Z(7, 32));
    expect(second.applied).toEqual({});
    expect(rows("handoff")).toHaveLength(1);
    expect(rows("notification").filter((n) => n.audience === "muse")).toHaveLength(1);
    // nobody took it by its end: it ends and the site writes «فاتت» (the old rule, after the ask)
    const end = await runWatchdog(Z(8, 2));
    expect(end.applied).toEqual({ expire_handoff: 1 });
    expect(rows("workflowRun")[0]).toMatchObject({ status: "missed" });
  });
});

describe("the pure steps of the rule", () => {
  const graph = { nodes: [{ id: "start", type: "trigger" }, { id: "a", type: "step" }, { id: "b", type: "step" }, { id: "c", type: "step", disabled: true }, { id: "d", type: "step" }] };
  it("the steps of get_jobs are the non-trigger, non-disabled ones", () => {
    expect(agentStepIds(graph)).toEqual(["a", "b", "d"]);
  });
  it("never sent = no state or only the site's guess; no proof = done by the agent's word with nothing to show", () => {
    const states = { start: { status: "done", at, inferred: true }, a: { status: "done", at, proof: "https://x/1" }, b: { status: "done", at }, d: { status: "done", at, inferred: true } } as never;
    expect(neverSentIds(graph, states)).toEqual(["d"]);
    expect(noProofIds(graph, states)).toEqual(["b"]);
    expect(noProofIds(graph, { a: { status: "done", at, note: "تمّ" }, b: { status: "done", at, proof: "1" }, d: { status: "skipped", at } } as never)).toEqual([]);
    expect(neverSentIds(graph, null)).toEqual(["a", "b", "d"]);
  });
  it("the step is marked «بلا دليل» only when the agent said done with nothing; a guess stays grey", () => {
    expect(NO_PROOF).toBe("بلا دليل");
    expect(isNoProof({ status: "done", at } as never)).toBe(true);
    expect(isNoProof({ status: "done", at, inferred: true } as never)).toBe(false);
    expect(isNoProof({ status: "done", at, note: "تمّ" } as never)).toBe(false);
    expect(isNoProof({ status: "failed", at } as never)).toBe(false);
  });
  it("the words", () => {
    expect(proofAskTitle(["s1", "s3"])).toBe("ابعت الدليل لـ: s1، s3");
    expect(missingStepsSentence([])).toBe("");
    expect(missingStepsSentence(["s2"])).toContain("ما انبعتت أبداً: s2");
  });
});

describe("4 · /api/health counts the missed slots next to green and grey", () => {
  it("a run the site wrote «فاتت» is a missed for its task (and its inferred steps are not counted as grey)", () => {
    const runs = [
      { task: "m", status: "missed", nodeStates: { s1: { status: "done", at, inferred: true } } },
      { task: "m", status: "missed", nodeStates: {} },
      { task: "m", status: "ok", nodeStates: { s1: { status: "done", at, proof: "x" }, s2: { status: "done", at } } },
      { task: "k", status: "ok", nodeStates: { s1: { status: "done", at, note: "تمّ" } } },
    ];
    const c = countProof(runs);
    expect(c).toMatchObject({ green: 2, grey: 1, missed: 2 });
    expect(c.tasks).toEqual([{ task: "k", green: 1, grey: 0, missed: 0 }, { task: "m", green: 1, grey: 1, missed: 2 }]);
  });
});

describe("2 + 3 · the reply and the request for the proof (the record is never refused)", () => {
  const INFO = { name: "t", version: "1" };
  const ctxOf = (actorKey: string): McpCtx => ({ tokenId: "t1", tokenName: actorKey, actor: { type: "agent", id: `mcp:${actorKey}` }, actorKey });
  let n = 0;
  const call = async (name: string, args: unknown, ctx: McpCtx) => {
    const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, TOOLS, ctx, INFO)).body as { result: { content: { text: string }[]; structuredContent?: any; isError?: boolean } };
    return { text: r.result.content[0]!.text, data: r.result.structuredContent, isError: !!r.result.isError };
  };
  const proofAsks = () => rows("handoff").filter((x) => x.kind === "needs_proof");

  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.workflow.create({ data: jobRow("daily-check", ["read", "judge", "send"], { assigneeKey: "muse" }) });
  });

  it("an `ok` run with a step done and nothing to show: the run is saved, ONE request «ابعت الدليل لـ: …» opens for the doer, and it does not repeat", async () => {
    await call("log_run", { job: "daily-check", ref: "r1", status: "running" }, ctxOf("muse"));
    const done = await call("log_run", { job: "daily-check", ref: "r1", status: "ok", nodes: [{ id: "read", status: "done", proof: "https://x/1" }, { id: "judge", status: "done" }, { id: "send", status: "done", note: "تمّ" }] }, ctxOf("muse"));
    expect(done.isError).toBe(false);
    expect(done.data.run.status).toBe("ok");
    expect(done.data.run.nodeStates.judge.status).toBe("done");
    expect(proofAsks()).toHaveLength(1);
    expect(proofAsks()[0]).toMatchObject({ workflowKey: "daily-check", runRef: "r1", status: "open", assignee: "muse", title: "ابعت الدليل لـ: judge", expiresAt: null });
    // the same call again, still without it: the same request, not a second one
    await call("log_run", { job: "daily-check", ref: "r1", status: "ok", node: { id: "judge", status: "done" } }, ctxOf("muse"));
    expect(proofAsks()).toHaveLength(1);
    expect(proofAsks()[0]!.status).toBe("open");
  });

  it("the request stays open when the run ends (the run's own requests close, this one waits) and closes the moment the proof arrives", async () => {
    await call("log_run", { job: "daily-check", ref: "r2", status: "ok", nodes: [{ id: "read", status: "done", proof: "1" }, { id: "judge", status: "done" }, { id: "send", status: "done", proof: "2" }] }, ctxOf("muse"));
    expect(proofAsks()).toHaveLength(1);
    expect(proofAsks()[0]!.status).toBe("open");
    const late = await call("log_run", { job: "daily-check", ref: "r2", node: { id: "judge", status: "done", proof: "https://x/judge" } }, ctxOf("muse"));
    expect(late.isError).toBe(false);
    expect(late.data.run.nodeStates.judge.proof).toBe("https://x/judge");
    expect(proofAsks()[0]).toMatchObject({ status: "done", doneBy: "auto" });
    // a run that comes with everything opens nothing
    await call("log_run", { job: "daily-check", ref: "r3", status: "ok", nodes: [{ id: "read", status: "done", proof: "1" }, { id: "judge", status: "done", note: "x" }, { id: "send", status: "done", proof: "2" }] }, ctxOf("muse"));
    expect(proofAsks().filter((x) => x.runRef === "r3")).toHaveLength(0);
  });

  it("an `ok` run while steps of get_jobs were never sent: the reply names them (missing_steps) with the same proof line", async () => {
    const r = await call("log_run", { job: "daily-check", ref: "r4", status: "ok", node: { id: "read", status: "done", proof: "https://x/1" } }, ctxOf("muse"));
    expect(r.isError).toBe(false);
    expect(r.data.missing_steps).toEqual(["judge", "send"]);
    expect(r.text).toContain("ما انبعتت أبداً: judge، send");
    expect(r.text).toContain("proof");
    expect(r.data.proof_rule).toBeTruthy();
    // steps never sent are named in the reply only: the request is for steps the agent said done and showed nothing for
    expect(proofAsks().filter((x) => x.runRef === "r4")).toHaveLength(0);
    // any other status says nothing about steps
    const running = await call("log_run", { job: "daily-check", ref: "r5", status: "running" }, ctxOf("muse"));
    expect(running.data.missing_steps).toEqual([]);
  });

  it("only an agent's own call opens the request (the site's own writes do not)", async () => {
    const { logRun } = await import("@/server/workflows");
    await logRun({ job: "daily-check", ref: "site1", status: "ok" }, { type: "system", id: "watchdog" }, "worker", new Date(), { site: true });
    expect(proofAsks()).toHaveLength(0);
  });

  it("the words reach the agent: the instructions and the tool's description say it", () => {
    expect(SERVER_INSTRUCTIONS).toContain("missing_steps");
    expect(SERVER_INSTRUCTIONS).toContain("سجّل تشغيلة");
    expect(TOOLS.find((t) => t.name === "log_run")!.description).toContain("missing_steps");
  });
});
