/**
 * T6 · B3 (D157): a job that logs `waiting` while the step it waits on is the owner's approval («موافقة أحمد») is NOT «واقفة»: it is «بانتظار المالك», it never rings as a stuck job,
 * and it shows up only inside the hourly digest. The rule is pure (src/core/owner-wait.ts); the watchdog plans «owner_wait» instead of «stuck» for it (src/core/watch-plan.ts), and the
 * dispatcher puts it in the digest even when it is alone (src/core/alert-digest.ts). The database is the in-memory stand-in (tests/helpers/fake-db.ts); nothing is sent.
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

import { DIGEST_GROUP, buildDigest, isDigestKind, planDigest } from "@/core/alert-digest";
import { runEventRow } from "@/core/events";
import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { canonicalKind, sleepDigest } from "@/core/notify-plan";
import { OWNER_WAIT_WORD, waitingOn, waitsOnOwner } from "@/core/owner-wait";
import { STUCK_WAITING_MIN, watchPlan, type WatchSnapshot } from "@/core/watch-plan";
import { stateOfRun } from "@/core/tasks-view";
import { runWatchdog } from "@/jobs/watchdog";
import type { WfGraph } from "@/core/workflow";

type Rows = Record<string, any>[];
const rows = (name: "notification" | "workflowRun"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 2, hh, mm));
const at = "2026-12-02T10:00:00.000Z";

// start → read → «موافقة أحمد» (approval) → post
const graph = {
  nodes: [
    { id: "start", type: "trigger", label: "بداية" },
    { id: "read", type: "step", label: "اقرا الأرقام", executor: "claude_mcp" },
    { id: "gate", type: "approval", label: "موافقة أحمد", executor: "claude_mcp" },
    { id: "post", type: "step", label: "نفّذ", executor: "claude_mcp" },
  ],
  edges: [
    { from: "start", to: "read" },
    { from: "read", to: "gate" },
    { from: "gate", to: "post" },
  ],
} as unknown as WfGraph;
const st = (status: string) => ({ status, at }) as never;

describe("what a waiting run waits on — pure", () => {
  it("only a waiting run waits on anything", () => {
    for (const status of ["running", "ok", "failed", "queued", "missed"]) expect(waitingOn({ status, nodeStates: {} }, graph)).toBeNull();
  });

  it("the step it stands at is the owner's approval: «بانتظار المالك», not «واقفة»", () => {
    // the agent logged `waiting` and said only that «read» is done: the next step of the drawing is the approval
    expect(waitingOn({ status: "waiting", nodeStates: { read: st("done") } }, graph)).toBe("owner");
    expect(waitsOnOwner({ status: "waiting", nodeStates: {} }, { nodes: graph.nodes.filter((n) => n.id !== "read"), edges: [{ from: "start", to: "gate" }, { from: "gate", to: "post" }] })).toBe(true);
    expect(OWNER_WAIT_WORD).toBe("بانتظار المالك");
  });

  it("a step the agent logged as «approval» is the owner's even with no drawing", () => {
    expect(waitingOn({ status: "waiting", nodeStates: { gate: st("approval") } })).toBe("owner");
    expect(waitingOn({ status: "waiting", nodeStates: { gate: st("approval") } }, graph)).toBe("owner");
  });

  it("anything else is a step that needs somebody: the first step not ended is an ordinary one, a handoff, or nothing says", () => {
    expect(waitingOn({ status: "waiting", nodeStates: {} }, graph)).toBe("step");
    expect(waitingOn({ status: "waiting", nodeStates: { read: st("running") } }, graph)).toBe("step");
    expect(waitingOn({ status: "waiting", nodeStates: { read: st("done"), gate: st("done"), post: st("waiting") } }, graph)).toBe("step");
    expect(waitingOn({ status: "waiting", nodeStates: { read: st("handoff"), gate: st("approval") } }, graph)).toBe("step");
    expect(waitingOn({ status: "waiting", nodeStates: {} })).toBe("step");
  });

  it("a step the owner switched off is not the one it waits on", () => {
    const off = { ...graph, nodes: graph.nodes.map((n) => (n.id === "gate" ? { ...n, disabled: true } : n)) } as WfGraph;
    expect(waitingOn({ status: "waiting", nodeStates: { read: st("done") } }, off)).toBe("step");
  });

  it("the screens say the same: the run's word is «بدها موافقتك», never «واقفة — بدها حدا»", () => {
    expect(stateOfRun({ status: "waiting", nodeStates: { read: st("done") } }, graph)).toBe("approval");
    expect(stateOfRun({ status: "waiting", nodeStates: { read: st("running") } }, graph)).toBe("stuck");
  });
});

describe("the plan", () => {
  const job = { key: "j", kind: "recurring", schedule: null, runsAt: null, endsAt: null, graceMin: 15, enabled: true, archivedAt: null, finishedAt: null, mergedInto: null, permission: "green", wake: "self", maxRunMin: 90, createdAt: Z(0), scheduleChangedAt: null, weekdays: null };
  const snap = (extra: Record<string, unknown>): WatchSnapshot => ({
    jobs: [job as never],
    runs: [{ id: "r1", jobKey: "j", ref: "r1", status: "waiting", trigger: "manual", scheduledFor: null, startedAt: Z(9, 0), heartbeatAt: null, updatedAt: Z(9, 0), ...extra }],
    handoffs: [],
    approvals: [],
    since: Z(0),
  });

  it("waiting on the owner past the limit is «owner_wait», and on anything else «stuck»", () => {
    const now = Z(9, STUCK_WAITING_MIN + 5);
    expect(watchPlan(snap({ waitsOnOwner: true }), now)).toEqual([{ type: "owner_wait", runId: "r1", minutes: STUCK_WAITING_MIN + 5 }]);
    expect(watchPlan(snap({}), now)).toEqual([{ type: "stuck", runId: "r1", minutes: STUCK_WAITING_MIN + 5 }]);
    expect(watchPlan(snap({ waitsOnOwner: true }), Z(9, 20))).toEqual([]);
  });
});

describe("the notice and the digest", () => {
  it("the notice is yellow, says «بانتظار المالك», and is not a «واقفة»", () => {
    const r = runEventRow({ kind: "run.owner_wait", runId: "r1", jobKey: "j", jobName: "جولة الإعلانات", minutes: 40 });
    expect(r.urgency).toBe("yellow");
    expect(r.title).toBe("جولة الإعلانات بانتظار المالك");
    expect(r.title).not.toContain("واقفة");
    expect(r.key).toBe("run.owner_wait:r1");
  });

  it("it is a digest kind: counted by job, in its own line, and never as the «واقفة» one", () => {
    expect(DIGEST_GROUP["run.owner_wait"]).toBe("owner");
    expect(isDigestKind("run.owner_wait")).toBe(true);
    expect(isDigestKind("run.stuck")).toBe(false);
    const d = buildDigest([
      { kind: "run.owner_wait", href: "/tasks/a", title: "جولة أ بانتظار المالك" },
      { kind: "run.owner_wait", href: "/tasks/b", title: "جولة ب بانتظار المالك" },
      { kind: "run.missed", href: "/tasks/c", title: "جولة ج فاتت 14:00" },
    ]);
    expect(d).toMatchObject({ owner: 2, noLog: 1, failed: 0 });
    expect(d.title).toBe("1 ما وصل تسجيلها · 2 بانتظار المالك");
    expect(d.body).toContain("بانتظار المالك: جولة أ، جولة ب");
  });

  it("alone, it is never sent as its own message: it waits for the hour, then goes as a digest of one (the others still go as one)", () => {
    const row = { id: "n1", kind: "run.owner_wait", href: "/tasks/a", title: "جولة أ بانتظار المالك" };
    const last = new Date("2026-12-02T09:30:00Z");
    expect(planDigest([row], last, new Date("2026-12-02T09:45:00Z"))).toMatchObject({ digest: [], wait: [row], single: null });
    expect(planDigest([row], null, new Date("2026-12-02T10:00:00Z"))).toMatchObject({ digest: [row], wait: [], single: null });
    // a «فاتت» alone still goes as itself (D137)
    const missed = { id: "n2", kind: "run.missed", href: "/tasks/b", title: "جولة ب فاتت 14:00" };
    expect(planDigest([missed], null, new Date("2026-12-02T10:00:00Z")).single).toEqual(missed);
  });

  it("it follows the owner's choice for «مهمة واقفة», and asleep it counts as «بانتظارك»", () => {
    expect(canonicalKind("run.owner_wait")).toBe("run.stuck");
    expect(sleepDigest(["run.owner_wait", "run.owner_wait", "run.stuck"]).title).toBe("وإنت نايم: 2 بانتظارك، 1 وقفت");
  });
});

describe("the watchdog", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: new Date(Date.UTC(2026, 10, 1)).toISOString() } } });
  });

  async function waiting(key: string, nodeStates: Record<string, unknown>, withGate: boolean) {
    const base = jobRow(key, ["read", "post"], { schedule: null, createdAt: new Date(Date.UTC(2026, 10, 1)) });
    const wf = await h.db.workflow.create({ data: withGate ? { ...base, graph } : base });
    const run = await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: `${key}-1`, status: "waiting", startedAt: Z(9, 0), nodeStates }, });
    rows("workflowRun").find((r) => r.id === run.id)!.updatedAt = Z(9, 0);
  }

  it("a job waiting on «موافقة أحمد» is not told as stuck: one «بانتظار المالك» notice, yellow, and nothing else — however many passes", async () => {
    await waiting("approvals", { read: st("done") }, true);
    const first = await runWatchdog(Z(9, 41));
    expect(first.applied).toEqual({ owner_wait: 1 });
    for (const m of [42, 43, 59]) expect((await runWatchdog(Z(9, m))).applied).toEqual({});
    const n = rows("notification");
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ kind: "run.owner_wait", urgency: "yellow", sentAt: null });
    expect(n[0]!.title).toContain("بانتظار المالك");
    expect(n.filter((x) => x.kind === "run.stuck")).toHaveLength(0);
  });

  it("a job waiting on an ordinary step is still «واقفة», told at once", async () => {
    await waiting("plain", {}, false);
    const out = await runWatchdog(Z(9, 41));
    expect(out.applied).toEqual({ stuck: 1 });
    expect(rows("notification")[0]).toMatchObject({ kind: "run.stuck", urgency: "orange" });
  });

  it("the job's own «واقفة» switch off keeps the owner's wait quiet too", async () => {
    await waiting("quiet", { read: st("done") }, true);
    rows("notification").length = 0;
    (h.db.workflow as unknown as { rows: Rows }).rows[0]!.notifyOn = ["missed", "failed"];
    await runWatchdog(Z(9, 41));
    expect(rows("notification")).toHaveLength(0);
  });
});
