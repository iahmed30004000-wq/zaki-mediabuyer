/**
 * v7 · H2 (D262) — the start watchdog: a task given to an agent with a due time and no «بلّشت» within N minutes (N the owner's, empty = off) is flagged once and the owner told once; «بلّشت» without «خلصت» by its time the same;
 * the work is offered to the next doer of his order (Claude only inside the day's cap); the task itself (assignee, executor, status) is never changed. Off while the hub switch is off or N is empty.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown>, allowed: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async () => undefined }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: false };
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));

import { DEFAULT_START_WATCH, MAX_FLAGS_PER_TICK, nextDoer, planFlags, startWatchOf, type WatchTask } from "@/core/start-watch";
import { runStartWatch } from "@/jobs/start-watch";
import { GET, PUT } from "@/app/api/start-watch/route";
import { jobRow } from "./helpers/fake-db";

type Rows = Record<string, any>[];
const rows = (t: unknown): Rows => (t as { rows: Rows }).rows;
const NOW = new Date("2026-12-14T10:00:00Z");
const min = (m: number) => new Date(NOW.getTime() + m * 60_000);
const T = (o: Partial<WatchTask> = {}): WatchTask => ({ id: "t1", title: "هوكات", status: "new", assignee: "hermes", dueAt: min(-45), startedAt: null, doneAt: null, archivedAt: null, notStartedFlaggedAt: null, notDoneFlaggedAt: null, ...o });
const S = { minutes: 30, order: ["hermes", "muse", "claude"], since: null as string | null };

describe("pure: the settings", () => {
  it("empty by default; N inside its range or empty; order cleaned, Claude always last", () => {
    expect(startWatchOf(null)).toEqual(DEFAULT_START_WATCH);
    expect(startWatchOf({ minutes: 2 })).toEqual({ minutes: null, order: [], since: null });
    expect(startWatchOf({ minutes: 30, order: ["claude", "hermes", "Bad Key", "hermes", 7, "ahmad"] })).toEqual({ minutes: 30, order: ["hermes", "claude"], since: null });
  });
  it("the next doer is the one after the task's own in the owner's order; none left = nobody; a Claude kind matches Claude", () => {
    expect(nextDoer(S.order, "hermes")).toBe("muse");
    expect(nextDoer(S.order, "muse")).toBe("claude");
    expect(nextDoer(S.order, "claude-laptop")).toBeNull();
    expect(nextDoer(S.order, "abdullah")).toBeNull();
    expect(nextDoer([], "hermes")).toBeNull();
  });
});

describe("pure: what is flagged", () => {
  it("N empty = nothing", () => expect(planFlags([T()], DEFAULT_START_WATCH, NOW)).toEqual([]));
  it("«ما بلّشت» only after the due time + N, once, for an agent's open task with no start", () => {
    expect(planFlags([T({ dueAt: min(-29) })], S, NOW)).toEqual([]);
    expect(planFlags([T({ dueAt: min(-30) })], S, NOW)).toEqual([{ id: "t1", kind: "not_started" }]);
    expect(planFlags([T({ notStartedFlaggedAt: min(-5) })], S, NOW)).toEqual([]);
    expect(planFlags([T({ dueAt: null })], S, NOW)).toEqual([]);
    expect(planFlags([T({ assignee: "abdullah" })], S, NOW)).toEqual([]);
    expect(planFlags([T({ assignee: null })], S, NOW)).toEqual([]);
    expect(planFlags([T({ status: "waiting_approval" })], S, NOW)).toEqual([]);
    expect(planFlags([T({ archivedAt: min(-1) })], S, NOW)).toEqual([]);
  });
  it("«بلّشت وما خلصت» once the due time has passed", () => {
    const started = T({ status: "doing", startedAt: min(-60), dueAt: min(-1) });
    expect(planFlags([started], S, NOW)).toEqual([{ id: "t1", kind: "not_done" }]);
    expect(planFlags([{ ...started, dueAt: min(10) }], S, NOW)).toEqual([]);
    expect(planFlags([{ ...started, notDoneFlaggedAt: min(-1) }], S, NOW)).toEqual([]);
    expect(planFlags([{ ...started, status: "done", doneAt: min(-2) }], S, NOW)).toEqual([]);
  });
  it("a task older than two days is left alone (switching on never floods), and one minute raises at most the cap", () => {
    expect(planFlags([T({ dueAt: new Date(NOW.getTime() - 3 * 86_400_000) })], S, NOW)).toEqual([]);
    const many = Array.from({ length: MAX_FLAGS_PER_TICK + 5 }, (_, i) => T({ id: `t${i}` }));
    expect(planFlags(many, S, NOW)).toHaveLength(MAX_FLAGS_PER_TICK);
  });
});

function seed(hub: boolean, settings: unknown) {
  for (const k of Object.keys(h.settings)) delete h.settings[k];
  h.settings["hub.agents"] = { on: hub };
  h.settings["hub.start_watch"] = settings;
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  const base = { note: null, executor: "hermes", priority: "normal", board: "main", source: "ui", countries: [], proof: null, startedBy: null, doneAt: null, createdAt: NOW, updatedAt: NOW, notStartedFlaggedAt: null, notDoneFlaggedAt: null, archivedAt: null, startedAt: null };
  rows(h.db.task).push({ ...base, id: "t1", title: "هوكات", status: "new", assignee: "hermes", dueAt: min(-45), linkType: "workflow", linkId: "daily-hooks" }, { ...base, id: "t2", title: "تقرير", status: "new", assignee: "abdullah", dueAt: min(-45), linkType: null, linkId: null });
  rows(h.db.workflow).push({ id: "w1", ...jobRow("daily-hooks", ["a"], { archivedAt: null, assigneeKey: "hermes" }) });
}

describe("the job", () => {
  it("does nothing while the hub switch is off or N is empty", async () => {
    seed(false, S);
    expect(await runStartWatch(NOW)).toEqual({ off: true });
    seed(true, { minutes: null, order: ["hermes"], since: null });
    expect(await runStartWatch(NOW)).toEqual({ off: true });
    expect(rows(h.db.notification)).toHaveLength(0);
  });
  it("flags once: a stamp, ONE notice for the owner, the work offered to the next doer; a second minute does nothing; the task itself is untouched", async () => {
    seed(true, S);
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 1 });
    const t = rows(h.db.task).find((x) => x.id === "t1")!;
    expect(t.notStartedFlaggedAt).toBeInstanceOf(Date);
    expect([t.assignee, t.executor, t.status]).toEqual(["hermes", "hermes", "new"]);
    expect(rows(h.db.notification).map((n) => [n.kind, n.title])).toEqual([["task.not_started", "«هوكات» ما بلّشت"]]);
    expect(rows(h.db.handoff).map((x) => [x.workflowKey, x.assignee])).toEqual([["daily-hooks", "muse"]]);
    expect(await runStartWatch(min(1))).toEqual({ flagged: 0, offered: 0 });
    expect(rows(h.db.notification)).toHaveLength(1);
  });
  it("a task tied to no job is flagged and told, but there is nothing to hand over", async () => {
    seed(true, S);
    rows(h.db.task)[1]!.assignee = "muse";
    expect(await runStartWatch(NOW)).toEqual({ flagged: 2, offered: 1 });
    expect(rows(h.db.handoff)).toHaveLength(1);
  });
  it("Claude is offered the work only when the owner's stuck rule is on and the day's cap has room; otherwise it is only flagged", async () => {
    seed(true, { minutes: 30, order: ["hermes", "claude"], since: null });
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 0 });
    expect(rows(h.db.handoff)).toHaveLength(0);
    seed(true, { minutes: 30, order: ["hermes", "claude"], since: null });
    h.settings["tasks.stuck_to_claude"] = { on: true, cap: 1, fix: "propose" };
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 1 });
    expect(rows(h.db.handoff).map((x) => x.assignee)).toEqual(["claude"]);
  });
  it("tasks due before the guard was switched on are never flagged", async () => {
    seed(true, { ...S, since: min(-10).toISOString() });
    expect(await runStartWatch(NOW)).toEqual({ flagged: 0, offered: 0 });
    expect(rows(h.db.notification)).toHaveLength(0);
  });
  it("a failed flag gives its stamp back (the owner is told the next minute)", async () => {
    seed(true, S);
    const notifications = rows(h.db.notification);
    const real = h.db.notification.create;
    (h.db.notification as any).create = async () => {
      throw new Error("db hiccup");
    };
    expect(await runStartWatch(NOW)).toEqual({ flagged: 0, offered: 0 });
    expect(rows(h.db.task).find((x) => x.id === "t1")!.notStartedFlaggedAt).toBeNull();
    (h.db.notification as any).create = real;
    expect(await runStartWatch(min(1))).toEqual({ flagged: 1, offered: 1 });
    expect(notifications).toHaveLength(1);
  });
  it("tasks due before the HUB switch went on are not flagged either (nobody could say «بلّشت» yet)", async () => {
    seed(true, S);
    h.settings["hub.agents"] = { on: true, since: min(-10).toISOString() };
    expect(await runStartWatch(NOW)).toEqual({ flagged: 0, offered: 0 });
  });
  it("Claude's slot: a full cap gives a flag with no handoff and ONE alarm; a refused handoff gives the slot back", async () => {
    seed(true, { minutes: 30, order: ["hermes", "claude"], since: null });
    h.settings["tasks.stuck_to_claude"] = { on: true, cap: 1, fix: "propose" };
    rows(h.db.stuckDay).push({ day: "2026-12-14", opened: 1, capAlarm: false });
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 0 });
    expect(rows(h.db.handoff)).toHaveLength(0);
    expect(rows(h.db.notification).filter((n) => n.kind === "stuck.cap")).toHaveLength(1);
    // a task whose title the privacy guard refuses: the handoff is refused, the slot is given back
    seed(true, { minutes: 30, order: ["hermes", "claude"], since: null });
    h.settings["tasks.stuck_to_claude"] = { on: true, cap: 3, fix: "propose" };
    rows(h.db.task)[0]!.title = "اتصل 0791234567";
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 0 });
    expect(rows(h.db.stuckDay).map((d) => d.opened)).toEqual([0]);
  });
  it("«بلّشت وما خلصت» tells the owner but does not hand the work to somebody else", async () => {
    seed(true, S);
    Object.assign(rows(h.db.task)[0]!, { status: "doing", startedAt: min(-70), dueAt: min(-5) });
    expect(await runStartWatch(NOW)).toEqual({ flagged: 1, offered: 0 });
    expect(rows(h.db.handoff)).toHaveLength(0);
  });
  it("a task that was started a second ago is not flagged «ما بلّشت» (the claim re-checks the task)", async () => {
    seed(true, S);
    const real = h.db.task.updateMany;
    (h.db.task as any).updateMany = async (a: any) => {
      rows(h.db.task)[0]!.startedAt = NOW;
      rows(h.db.task)[0]!.status = "doing";
      return real.call(h.db.task, a);
    };
    expect(await runStartWatch(NOW)).toEqual({ flagged: 0, offered: 0 });
    (h.db.task as any).updateMany = real;
    expect(rows(h.db.notification)).toHaveLength(0);
  });
  it("«بلّشت وما خلصت» is flagged after its time, once", async () => {
    seed(true, S);
    Object.assign(rows(h.db.task)[0]!, { status: "doing", startedAt: min(-70), notStartedFlaggedAt: null, dueAt: min(-5) });
    expect(await runStartWatch(NOW)).toMatchObject({ flagged: 1 });
    expect(rows(h.db.notification).map((n) => n.kind)).toEqual(["task.not_done"]);
    expect(rows(h.db.task)[0]!.notDoneFlaggedAt).toBeInstanceOf(Date);
  });
});

describe("the owner's door", () => {
  beforeEach(() => {
    for (const k of Object.keys(h.settings)) delete h.settings[k];
    h.allowed = true;
  });
  const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  it("owner only (both ways); N inside its range or empty; strict body", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put({ minutes: 30, order: [] })).status).toBe(403);
    h.allowed = true;
    expect(await (await GET()).json()).toEqual({ minutes: null, order: [], since: null });
    expect((await put({ minutes: 45, order: ["hermes", "claude"] })).status).toBe(200);
    expect(h.settings["hub.start_watch"]).toMatchObject({ minutes: 45, order: ["hermes", "claude"], since: expect.any(String) });
    const since = (h.settings["hub.start_watch"] as { since: string }).since;
    expect((await put({ minutes: 60, order: [] })).status).toBe(200);
    expect((h.settings["hub.start_watch"] as { since: string }).since).toBe(since);
    expect((await put({ minutes: null, order: [] })).status).toBe(200);
    // off and on again starts a new moment
    await put({ minutes: null, order: [] });
    expect((h.settings["hub.start_watch"] as { since: string | null }).since).toBe(since);
    await new Promise((r) => setTimeout(r, 5));
    await put({ minutes: 20, order: [] });
    expect((h.settings["hub.start_watch"] as { since: string }).since).not.toBe(since);
    expect((await put({ minutes: 1, order: [] })).status).toBe(400);
    expect((await put({ minutes: 30, order: ["Bad Key"] })).status).toBe(400);
    expect((await put({ minutes: 30, order: ["ahmad"] })).status).toBe(400);
    expect((await put({ minutes: 30, order: [], extra: 1 })).status).toBe(400);
  });
  it("the worker runs it beside the clock and a failure never stops the round (source guard)", () => {
    const w = readFileSync("worker/index.ts", "utf8");
    expect(w).toContain("await runStartWatch(now).catch(");
    expect(w.indexOf("runWatchdog(now)")).toBeLessThan(w.indexOf("runStartWatch(now)"));
  });
});
