/**
 * T4 · item 8 — the whole road for every kind of job, on the in-memory stand-in for the database and a PRETEND sender:
 *   schedule (the job's slots) → log_run (the real writer of runs) → the report the run keeps → the alert (the watchdog's notice and the ONE sender's digest).
 * Nothing real is ever reached: the global `fetch` is replaced by a trap that fails the test if anything uses it, and the only door that works is the pretend Telegram given to the sender.
 * The kinds: recurring (the agent wakes itself) · recurring woken by the site (a request in the queue) · one-off · window · manual · a failed run · a draft · a job of an agent that is not connected.
 * (A job the site runs itself — a recipe, the engine — is read by tests/recipes-run.test.ts and tests/engine.test.ts; it never waits for an agent's log.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb()) as never;
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", async (orig) => ({ ...(await orig<typeof import("@/adapters/telegram")>()), telegramFromEnv: () => null }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { slotRef } from "@/core/slot-for";
import { dispatchDue } from "@/jobs/notify-dispatch";
import { runWatchdog } from "@/jobs/watchdog";
import { logRun } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));
const SLOT = Z(7, 0); // 10:00 Amman
const agent = { type: "agent" as const, id: "mcp:claude" };
const DRAFT = { nodes: [{ id: "start", type: "trigger", label: "بداية" }, { id: "a", type: "step", label: "ناقص: شو بيصير هون" }], edges: [{ from: "start", to: "a" }] };

const outbound = vi.fn(async () => {
  throw new Error("OUTBOUND CALL — nothing may leave in a test");
});
const realFetch = globalThis.fetch;
/** the only open door: a recorder that never leaves the process */
/** the sender: T9 · D168 — a problem goes to its Telegram topic (tests/t9-topics-feed.test.ts), never to the owner's own chat; what the sender itself still carries is the phone. Pretend phone: records every push, never goes out */
const pushed = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/adapters/fcm", async (orig) => ({ ...(await orig<typeof import("@/adapters/fcm")>()), sendFcm: async (_c: unknown, _d: unknown, m: { title: string; body: string }) => { pushed.list.push(`${m.title}\n${m.body}`); return { ok: true }; } }));
function pretendTelegram() {
  pushed.list.length = 0;
  rows("pushDevice").push({ id: "d-phone", userId: "u-owner", token: "phone-A-installation-id", kind: "fcm_fid", revokedAt: null });
  return { sent: pushed.list, deps: { fcm: { projectId: "p", account: { client_email: "svc@p.iam.gserviceaccount.com", private_key: "x" } } as never, origin: "https://x.test", telegram: null } };
}
const addJob = (key: string, extra: Record<string, unknown> = {}) => h.db.workflow.create({ data: { ...jobRow(key, ["read", "judge"]), schedule: "0 10 * * *", createdAt: OLD, ...extra } });
const runOf = (key: string) => rows("workflowRun").filter((r) => rows("workflow").find((w) => w.id === r.workflowId)?.key === key);
const noticesOf = (key: string) => rows("notification").filter((n) => n.href === `/tasks/${key}`);

beforeEach(async () => {
  vi.stubGlobal("fetch", outbound);
  outbound.mockClear();
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.db.lock.held = false;
  await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
  await (h.db as unknown as { user: { create: (a: unknown) => Promise<unknown> } }).user.create({ data: { id: "u-owner", email: "o@x.test", role: "OWNER", active: true } });
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", lastSeenAt: new Date("2026-11-21T00:00:00Z") } });
  await h.db.actor.create({ data: { key: "muse", name: "ميوز", kind: "agent" } });
  await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h1", prefix: "mb_c", actorKey: "claude" } });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = realFetch;
});

describe("every kind of job, from its schedule to its alert", () => {
  it("recurring, the agent wakes itself: a logged run answers its slot (and keeps its report); a slot nobody answered is «فاتت» and told", async () => {
    await addJob("rec-ok");
    await addJob("rec-silent");
    // schedule → log_run (start and end, one ref) → the report is kept on the run
    await logRun({ job: "rec-ok", ref: "rec-ok-1", status: "running", scheduled_for: SLOT.toISOString() }, agent, "mcp", Z(7, 1), { actorKey: "claude" });
    await logRun({ job: "rec-ok", ref: "rec-ok-1", status: "ok", summary: "خلص بلا مشاكل", report: "التقرير الكامل", scheduled_for: SLOT.toISOString() }, agent, "mcp", Z(7, 9), { actorKey: "claude" });
    const pass = await runWatchdog(Z(7, 20));
    expect(pass.planned).toEqual({ miss: 1 });
    const ok = runOf("rec-ok");
    expect(ok).toHaveLength(1);
    expect(ok[0]).toMatchObject({ status: "ok", summary: "خلص بلا مشاكل", report: "التقرير الكامل", doneBy: "claude" });
    expect(noticesOf("rec-ok")).toHaveLength(0);
    expect(runOf("rec-silent")[0]).toMatchObject({ status: "missed", ref: slotRef(SLOT) });
    expect(noticesOf("rec-silent")).toHaveLength(1);
    const tg = pretendTelegram();
    await dispatchDue(Z(7, 21), tg.deps);
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]).toContain("rec-silent");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("recurring, woken by the site: a request waits in the queue for Claude; its log answers it and closes the request — no «فاتت»", async () => {
    await addJob("woken", { wake: "site" });
    await runWatchdog(Z(7, 1));
    const h1 = rows("handoff");
    expect(h1).toHaveLength(1);
    expect(h1[0]).toMatchObject({ workflowKey: "woken", assignee: "claude", runRef: slotRef(SLOT), status: "open" });
    await logRun({ job: "woken", ref: slotRef(SLOT), status: "ok", summary: "تم" }, agent, "mcp", Z(7, 8), { actorKey: "claude" });
    expect(rows("handoff")[0]!.status).toBe("done");
    await runWatchdog(Z(7, 30));
    expect(runOf("woken").map((r) => r.status)).toEqual(["ok"]);
    expect(rows("notification")).toHaveLength(0);
  });

  it("a one-off: it runs, it is finished once, and nothing is told; if it never ran it is «فاتت» at its moment", async () => {
    await addJob("once-ran", { kind: "once", schedule: null, runsAt: SLOT, createdAt: Z(5, 0) });
    await addJob("once-lost", { kind: "once", schedule: null, runsAt: SLOT, createdAt: Z(5, 0) });
    await logRun({ job: "once-ran", ref: "o1", status: "ok", scheduled_for: SLOT.toISOString() }, agent, "mcp", Z(7, 3), { actorKey: "claude" });
    const pass = await runWatchdog(Z(7, 30));
    expect(pass.applied).toEqual({ miss: 1, finish_job: 1 });
    expect(rows("workflow").find((w) => w.key === "once-ran")!.finishedAt).toEqual(Z(7, 30));
    expect(noticesOf("once-ran")).toHaveLength(0);
    expect(noticesOf("once-lost")).toHaveLength(1);
  });

  it("a window: its slots are watched until it ends, then it is finished", async () => {
    await addJob("win", { kind: "window", schedule: "0 * * * *", endsAt: Z(7, 0), createdAt: Z(5, 30) });
    const pass = await runWatchdog(Z(8, 30));
    expect(pass.applied.finish_job).toBe(1);
    expect(rows("workflow").find((w) => w.key === "win")!.finishedAt).toEqual(Z(8, 30));
    // after it ended nothing more is expected of it
    expect((await runWatchdog(Z(9, 30))).planned).toEqual({});
  });

  it("manual: a run the owner or the agent starts is logged and reported, and nothing is ever «فاتت» or told", async () => {
    await addJob("manual", { kind: "manual", schedule: null });
    await logRun({ job: "manual", ref: "m1", status: "ok", trigger: "manual", summary: "جرّبتها", report: "نص" }, agent, "mcp", Z(9, 0), { actorKey: "claude" });
    expect((await runWatchdog(Z(12, 0))).planned).toEqual({});
    expect(runOf("manual")[0]).toMatchObject({ status: "ok", trigger: "manual", report: "نص" });
    expect(rows("notification")).toHaveLength(0);
  });

  it("a run that failed is «فشلت» (not «ما وصل تسجيل») and comes in the same digest, apart", async () => {
    await addJob("broke");
    await addJob("silent");
    await logRun({ job: "broke", ref: "b1", status: "running", scheduled_for: SLOT.toISOString() }, agent, "mcp", Z(7, 1), { actorKey: "claude" });
    await logRun({ job: "broke", ref: "b1", status: "failed", summary: "الخطوة 2 رجعت خطأ", scheduled_for: SLOT.toISOString(), node: { id: "judge", status: "failed", error: "ما وصلت للأرقام" } }, agent, "mcp", Z(7, 6), { actorKey: "claude" });
    await runWatchdog(Z(7, 20));
    expect(rows("notification").map((n) => n.kind).sort()).toEqual(["run.failed", "run.missed"]);
    const tg = pretendTelegram();
    await dispatchDue(Z(7, 21), tg.deps);
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]).toContain("1 ما وصل تسجيلها · 1 فشلت");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("a draft (every step «ناقص») and a job of an agent that is not connected: no «فاتت»; the agent is told about ONCE", async () => {
    await addJob("sketch", { graph: DRAFT });
    for (let i = 0; i < 5; i++) await addJob(`muse-${i}`, { assigneeKey: "muse", executor: "muse" });
    await runWatchdog(Z(7, 20));
    await runWatchdog(Z(7, 40));
    await runWatchdog(Z(8, 10));
    expect(rows("workflowRun")).toHaveLength(0);
    const n = rows("notification");
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ kind: "agent.unlinked", key: "agent.unlinked:muse" });
    const tg = pretendTelegram();
    await dispatchDue(Z(8, 11), tg.deps);
    await dispatchDue(Z(9, 30), tg.deps);
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]).toContain("ميوز مش مربوط");
    expect(outbound).not.toHaveBeenCalled();
  });

  it("an alert never goes anywhere the test did not open: with no sender at all, everything stays in the bell", async () => {
    await addJob("lonely");
    await runWatchdog(Z(7, 20));
    const stats = await dispatchDue(Z(7, 21), { fcm: null, telegram: null, origin: "https://x.test" });
    expect(stats.sent).toBe(0);
    expect(rows("notification")[0]!.sentAt).toBeNull();
    expect(outbound).not.toHaveBeenCalled();
  });
});
