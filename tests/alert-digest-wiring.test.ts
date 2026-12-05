/**
 * T4 · D137 — the whole road of the alerts on the in-memory stand-in for the database: the watchdog plans, the notices are written, and the ONE sender decides what leaves.
 * Nothing real is ever called: Telegram is a pretend server that records what it was given (and the test asserts what it was given — and that nothing else left).
 *   • 24 jobs of an unconnected agent → ONE notice about the agent, no «فاتت» per job, no «فاتت» per slot.
 *   • a draft (all steps «ناقص») → nothing at all.
 *   • the connected agent's missed jobs → ONE digest, then silence for an hour, then the next digest.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb()) as never;
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
// the watchdog's own imports must not reach anything outside: the real senders are replaced by pretend ones
vi.mock("@/adapters/telegram", async (orig) => ({ ...(await orig<typeof import("@/adapters/telegram")>()), telegramFromEnv: () => null }));

import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { runWatchdog } from "@/jobs/watchdog";
import { dispatchDue } from "@/jobs/notify-dispatch";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const OLD = new Date(Date.UTC(2026, 10, 1));
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 22, hh, mm));
/** the sender: T9 · D168 — a problem goes to its Telegram topic (tests/t9-topics-feed.test.ts), never to the owner's own chat; what the sender itself still carries is the phone. Pretend phone: records every push, never goes out */
const pushed = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/adapters/fcm", async (orig) => ({ ...(await orig<typeof import("@/adapters/fcm")>()), sendFcm: async (_c: unknown, _d: unknown, m: { title: string; body: string }) => { pushed.list.push(`${m.title}\n${m.body}`); return { ok: true }; } }));
function pretendTelegram() {
  pushed.list.length = 0;
  rows("pushDevice").push({ id: "d-phone", userId: "u-owner", token: "phone-A-installation-id", kind: "fcm_fid", revokedAt: null });
  return { sent: pushed.list, deps: { fcm: { projectId: "p", account: { client_email: "svc@p.iam.gserviceaccount.com", private_key: "x" } } as never, origin: "https://x.test", telegram: null } };
}
async function addJob(key: string, extra: Record<string, unknown> = {}) {
  return h.db.workflow.create({ data: { ...jobRow(key, ["read", "judge"]), schedule: "0 10 * * *", createdAt: OLD, ...extra } });
}
const DRAFT_GRAPH = { nodes: [{ id: "start", type: "trigger", label: "بداية" }, { id: "a", type: "step", label: "ناقص: شو بيصير هون" }], edges: [{ from: "start", to: "a" }] };

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.db.lock.held = false;
  await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: OLD.toISOString() } } });
  await (h.db as unknown as { user: { create: (a: unknown) => Promise<unknown> } }).user.create({ data: { id: "u-owner", email: "o@x.test", role: "OWNER", active: true } });
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", lastSeenAt: new Date("2026-11-21T00:00:00Z") } });
  await h.db.actor.create({ data: { key: "muse", name: "ميوز", kind: "agent" } });
  await h.db.apiToken.create({ data: { name: "claude", tokenHash: "h1", prefix: "mb_c", actorKey: "claude" } });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("a night like the one with 35 messages", () => {
  async function seedNight() {
    for (let i = 0; i < 3; i++) await addJob(`claude-${i}`);
    for (let i = 0; i < 24; i++) await addJob(`muse-${i}`, { assigneeKey: "muse", executor: "muse" });
    await addJob("sketch", { graph: DRAFT_GRAPH });
  }

  it("the watchdog writes 3 missed runs and ONE notice about Muse — nothing for the 24, nothing for the draft", async () => {
    await seedNight();
    const pass = await runWatchdog(Z(7, 20));
    expect(pass.planned).toEqual({ miss: 3, unlinked: 1 });
    expect(rows("workflowRun").map((r) => r.status)).toEqual(["missed", "missed", "missed"]);
    const kinds = rows("notification").map((n) => n.kind).sort();
    expect(kinds).toEqual(["agent.unlinked", "run.missed", "run.missed", "run.missed"]);
    const u = rows("notification").find((n) => n.kind === "agent.unlinked")!;
    expect(u).toMatchObject({ key: "agent.unlinked:muse", title: "ميوز مش مربوط", href: "/settings/connections" });
    expect(u.body).toContain("24 مهمة");
    // every later pass of the clock: still nothing more about Muse
    const again = await runWatchdog(Z(7, 21));
    expect(again.planned).toEqual({});
    expect(rows("notification")).toHaveLength(4);
  });

  it("the sender: ONE digest for the 3, ONE notice for Muse — and a quiet hour after", async () => {
    await seedNight();
    await runWatchdog(Z(7, 20));
    const tg = pretendTelegram();
    await dispatchDue(Z(7, 21), tg.deps);
    expect(tg.sent).toHaveLength(2);
    const digest = tg.sent.find((m) => m.includes("ما وصل تسجيلها"))!;
    expect(digest).toContain("3 ما وصل تسجيلها");
    expect(digest).not.toContain("فشل");
    expect(tg.sent.some((m) => m.includes("ميوز مش مربوط"))).toBe(true);
    expect(rows("notification").every((n) => n.sentAt)).toBe(true);

    // an hour of new trouble: a fourth Claude job misses at 13:00 Amman... it waits, nothing goes
    await addJob("claude-late", { schedule: "30 10 * * *" });
    await runWatchdog(Z(7, 50));
    await dispatchDue(Z(7, 51), tg.deps);
    expect(tg.sent).toHaveLength(2);
    expect(rows("notification").find((n) => n.href === "/tasks/claude-late")).toMatchObject({ sentAt: null, lastError: "digest_wait" });
    // not before the hour is over
    await dispatchDue(Z(8, 19), tg.deps);
    expect(tg.sent).toHaveLength(2);
    // after the hour: the next digest — alone, so it goes as itself
    await dispatchDue(Z(8, 22), tg.deps);
    expect(tg.sent).toHaveLength(3);
    expect(tg.sent[2]).toContain("claude-late");
  });

  it("a job that FAILED is told apart from one that sent no log, in the same digest", async () => {
    await addJob("silent-1");
    await addJob("broke-1");
    await runWatchdog(Z(7, 20));
    // the second one did run (the agent logged it), and it failed
    const run = rows("workflowRun").find((r) => rows("workflow").find((w) => w.id === r.workflowId)?.key === "broke-1")!;
    Object.assign(run, { status: "failed", endReason: "error", doneBy: "claude" });
    const { emit } = await import("@/server/events");
    await emit({ kind: "run.failed", runId: run.id, jobKey: "broke-1", jobName: "مهمة broke-1", scheduledFor: run.scheduledFor, detail: "الخطوة 2 رجعت خطأ" }, null);
    const tg = pretendTelegram();
    await dispatchDue(Z(7, 22), tg.deps);
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]).toContain("1 ما وصل تسجيلها · 1 فشلت");
  });

  it("when an agent becomes connected its jobs are watched again, one by one, like any other job's", async () => {
    await addJob("muse-1", { assigneeKey: "muse", executor: "muse" });
    await runWatchdog(Z(7, 20));
    expect(rows("workflowRun")).toHaveLength(0);
    await h.db.actor.updateMany({ where: { key: "muse" }, data: { lastSeenAt: Z(7, 30) } });
    await h.db.apiToken.create({ data: { name: "muse", tokenHash: "h2", prefix: "mb_m", actorKey: "muse" } });
    await runWatchdog(Z(7, 40));
    // D216: Muse is asked to log the slot first (a queued run under the slot's ref); «فاتت» comes only if nobody takes the request
    expect(rows("workflowRun").map((r) => r.status)).toEqual(["queued"]);
    expect(rows("handoff").map((r) => [r.assignee, r.title])).toEqual([["muse", expect.stringContaining("سجّل تشغيلة")]]);
  });
});

describe("who counts as connected (an older token is tied to nobody and always acted as Claude)", () => {
  it("Claude with an untied token that has been used, or a run written by it (doneBy null, source mcp), is connected; Muse with nothing is not", async () => {
    const { loadAgentLinks } = await import("@/server/agent-link");
    await h.db.actor.updateMany({ where: { key: "claude" }, data: { lastSeenAt: null } });
    rows("apiToken").length = 0;
    expect((await loadAgentLinks(["claude", "muse"])).get("claude")).toMatchObject({ linked: false, why: "no_token" });
    await h.db.apiToken.create({ data: { name: "old", tokenHash: "h-old", prefix: "mbm_old", actorKey: null, scopes: ["mcp"] } });
    expect((await loadAgentLinks(["claude"])).get("claude")).toMatchObject({ linked: false, why: "never_heard" });
    await h.db.apiToken.updateMany({ where: { tokenHash: "h-old" }, data: { lastUsedAt: new Date("2026-11-21T10:00:00Z") } });
    expect((await loadAgentLinks(["claude"])).get("claude")).toMatchObject({ linked: true, key: "claude" });
    // …or it has logged a run (an old token's runs carry no doneBy)
    await h.db.apiToken.updateMany({ where: { tokenHash: "h-old" }, data: { lastUsedAt: null } });
    const wf = await addJob("any");
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "r1", status: "ok", source: "mcp", doneBy: null, startedAt: new Date("2026-11-21T10:00:00Z") } });
    expect((await loadAgentLinks(["claude", "muse"])).get("claude")?.linked).toBe(true);
    expect((await loadAgentLinks(["claude", "muse"])).get("muse")).toMatchObject({ linked: false, why: "no_token" });
  });
});
