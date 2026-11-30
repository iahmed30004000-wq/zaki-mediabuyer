/**
 * AUDIT A16 (D130): five executors, one queue. A busy executor makes a task that bends wait its turn; a task that must start on time goes to its fallback once;
 * two takers of one request get one; an executor that says nothing reads «ما استلم»; n8n is posted to once, only while it has room, and may report only its own run.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ db: null as any, fires: [] as Record<string, any>[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const db: any = makeFakeDb();
  db.routineFire = makeTable(() => ({ target: "claude", status: "sending", attempts: 0, httpStatus: null, sentAt: null, note: null }), [["jobKey", "runRef"]], () => new Date());
  // the one compound key the shared stand-in cannot flatten by name
  const update = db.routineFire.update.bind(db.routineFire);
  db.routineFire.update = (a: { where: Row; data: Row }) => update({ where: a.where.jobKey_runRef ?? a.where, data: a.data });
  h.db = db;
  return { db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { EXECUTORS, hasRoom, onExpiry, queueOrder } from "@/core/executors";
import { sameSiteRequest } from "@/core/auth-guards";
import { claimHandoff, createHandoff, endExpired, listHandoffs } from "@/server/handoffs";
import { checkPushUrl, dispatchPush } from "@/server/executors";
import { ReportBody, reportFromExecutor } from "@/server/executor-report";

/** 01:15 in Amman */
const NOW = new Date("2026-11-30T22:15:00.000Z");
const min = (m: number) => new Date(NOW.getTime() + m * 60_000);
const system = { type: "system" as const, id: "watchdog" };
const agent = { type: "agent" as const, id: "t" };

const job = (key: string, over: Row = {}) => h.db.workflow.create({ data: jobRow(key, ["work"], { assigneeKey: "muse", enabled: true, flexible: true, lateMin: null, fallbackKey: null, priority: "normal", ...over }) });
const ask = (key: string, at: Date) => createHandoff({ workflow: key, kind: "manual_run", title: `شغّل ${key}`, run_ref: `slot-${key}` }, system, at, { scheduledFor: at, trigger: "schedule" });
const runOf = async (key: string) => (await h.db.workflowRun.findFirst({ where: { ref: `slot-${key}` } })) as Row;
const reqOf = async (key: string) => (await h.db.handoff.findFirst({ where: { workflowKey: key } })) as Row;

beforeEach(async () => {
  for (const t of ["workflow", "workflowRun", "workflowVersion", "handoff", "actor", "routineFire", "notification"]) await h.db[t].deleteMany();
  for (const e of EXECUTORS) await h.db.actor.create({ data: { key: e.key, name: e.name, kind: "agent", concurrency: e.concurrency, pushUrl: null } });
});

describe("the rules — pure", () => {
  const base = { holding: 1, concurrency: 1, flexible: true, due: NOW, now: min(30), assignee: "muse", fallback: null };
  it("five executors; only n8n takes many at once", () => {
    expect(EXECUTORS.map((e) => [e.key, e.concurrency])).toEqual([["site", 1], ["claude", 1], ["muse", 1], ["hermes", 1], ["n8n", 5]]);
  });
  it("a task that bends waits while busy, the same day only; free or the next day it is missed", () => {
    expect(onExpiry(base)).toEqual({ do: "wait", until: min(35) });
    expect(onExpiry({ ...base, holding: 0 })).toEqual({ do: "miss" });
    expect(onExpiry({ ...base, now: min(24 * 60) })).toEqual({ do: "miss" });
  });
  it("a task that must start on time goes to its fallback — never to itself or to the site's engine", () => {
    const late = { ...base, flexible: false, fallback: "hermes" };
    expect(onExpiry(late)).toEqual({ do: "fallback", to: "hermes" });
    expect(onExpiry({ ...late, assignee: "hermes" })).toEqual({ do: "miss" });
    expect(onExpiry({ ...late, fallback: "site" })).toEqual({ do: "miss" });
  });
  it("room and order: the urgent first, then the earlier due", () => {
    expect([hasRoom(0, 1), hasRoom(1, 1), hasRoom(4, 5), hasRoom(0, 0)]).toEqual([true, false, true, true]);
    const rows = [{ k: "b", p: "normal", d: min(2) }, { k: "low", p: "low", d: min(0) }, { k: "a", p: "normal", d: min(1) }, { k: "urgent", p: "high", d: min(9) }];
    expect(queueOrder(rows, (r) => ({ priority: r.p, due: r.d })).map((r) => r.k)).toEqual(["urgent", "a", "b", "low"]);
  });
});

describe("overlap: Muse busy since 1:15, another job due 1:30", () => {
  it("the second waits «بالدور» past its window and starts when the first ends", async () => {
    await job("long");
    await job("next");
    const first = await ask("long", NOW);
    await claimHandoff(first.handoff.id, "muse", agent, min(1), { actorKey: "muse" });
    const second = await ask("next", min(15));
    // it cannot be taken while Muse holds one
    await expect(claimHandoff(second.handoff.id, "muse", agent, min(16), { actorKey: "muse" })).rejects.toMatchObject({ status: 409 });
    // 30 minutes after its slot its window is over, and the first is still running
    expect(await endExpired(min(46))).toBe(0);
    expect(await reqOf("next")).toMatchObject({ status: "open", assignee: "muse", expiresAt: min(51) });
    expect(await runOf("next")).toMatchObject({ status: "queued", summary: "بالدور — المنفّذ مشغول" });
    await h.db.handoff.updateMany({ where: { workflowKey: "long" }, data: { status: "done" } });
    await claimHandoff(second.handoff.id, "muse", agent, min(47), { actorKey: "muse" });
    expect((await runOf("next")).status).toBe("running");
  });

  it("«بوقتها» with a fallback: five minutes late it goes to the other executor", async () => {
    await job("long");
    await job("strict", { flexible: false, lateMin: 5, fallbackKey: "hermes" });
    const first = await ask("long", NOW);
    await claimHandoff(first.handoff.id, "muse", agent, min(1), { actorKey: "muse" });
    await ask("strict", min(15));
    expect((await reqOf("strict")).expiresAt).toEqual(min(20));
    expect(await endExpired(min(20))).toBe(0);
    expect(await reqOf("strict")).toMatchObject({ status: "open", assignee: "hermes", expiresAt: min(25) });
    expect((await runOf("strict")).summary).toContain("هيرميز");
    // the fallback says nothing either: once only, then it is missed
    expect(await endExpired(min(25))).toBe(1);
    expect(await runOf("strict")).toMatchObject({ status: "missed", summary: "هيرميز ما استلم" });
  });

  it("an executor that never answers reads «ما استلم»", async () => {
    await job("alone");
    await ask("alone", NOW);
    expect(await endExpired(min(30))).toBe(1);
    expect(await runOf("alone")).toMatchObject({ status: "missed", summary: "ميوز ما استلم" });
  });

  it("NEGATIVE: two takers race one request — one gets it", async () => {
    await job("race", { assigneeKey: "hermes" });
    const r = await ask("race", NOW);
    const take = () => claimHandoff(r.handoff.id, "hermes", agent, min(1), { actorKey: "hermes" });
    const got = await Promise.allSettled([take(), take()]);
    expect(got.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("the queue is read urgent first", async () => {
    await job("plain");
    await job("urgent", { priority: "high" });
    await ask("plain", NOW);
    await ask("urgent", min(1));
    expect((await listHandoffs({ assignee: "muse" }, min(2))).map((x) => x.workflowKey)).toEqual(["urgent", "plain"]);
  });
});

describe("n8n: pushed once, within its room, and it reports only its own", () => {
  const sent: Row[] = [];
  const ok = (async (_u: string, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), new Response("ok"))) as unknown as typeof fetch;

  beforeEach(async () => {
    sent.length = 0;
    await h.db.actor.updateMany({ where: { key: "n8n" }, data: { pushUrl: "https://hooks.example.com/webhook/x", concurrency: 1 } });
    await job("sync-a", { assigneeKey: "n8n" });
    await job("sync-b", { assigneeKey: "n8n" });
    await ask("sync-a", NOW);
    await ask("sync-b", min(1));
  });

  it("posts only what it has room for, never twice", async () => {
    expect(await dispatchPush(min(2), ok)).toEqual({ sent: 1, failed: 0 });
    expect(await dispatchPush(min(3), ok)).toEqual({ sent: 0, failed: 0 });
    expect(sent.map((x) => x.job)).toEqual(["sync-a"]);
    expect(Object.keys(sent[0]!).sort()).toEqual(["handoff", "job", "name", "run", "scheduled_for", "steps"]);
  });

  it("a report takes the request, ends the run and the request", async () => {
    const who = { actorKey: "n8n", tokenName: "n8n" };
    await reportFromExecutor({ job: "sync-a", run: "slot-sync-a", status: "running" }, who, min(2));
    expect((await reqOf("sync-a")).status).toBe("claimed");
    const end = await reportFromExecutor({ job: "sync-a", run: "slot-sync-a", status: "ok", summary: "انعملت المزامنة" }, who, min(3));
    expect(end.status).toBe("ok");
    expect((await reqOf("sync-a")).status).toBe("done");
    expect((await runOf("sync-a")).status).toBe("ok");
  });

  it("NEGATIVE: another executor, or a run nobody asked it for, is refused", async () => {
    await expect(reportFromExecutor({ job: "sync-a", run: "slot-sync-a", status: "ok" }, { actorKey: "hermes", tokenName: "x" }, min(2))).rejects.toMatchObject({ status: 403 });
    await expect(reportFromExecutor({ job: "sync-a", run: "other", status: "ok" }, { actorKey: "n8n", tokenName: "x" }, min(2))).rejects.toMatchObject({ status: 403 });
    expect(() => ReportBody.parse({ job: "sync-a", run: "r", status: "queued" })).toThrow();
  });

  it("the report door takes a token without a browser; the owner's executor settings do not", () => {
    const from = (path: string) => sameSiteRequest({ method: "POST", path, origin: "https://elsewhere.example", secFetchSite: "cross-site", hosts: ["mb.example"] });
    expect(from("/api/executor/report")).toBe(true);
    expect(from("/api/executors")).toBe(false);
  });

  it("a push address is https and carries no password", () => {
    expect(checkPushUrl("https://n8n.example.com/webhook/a")).toContain("https://");
    for (const bad of ["http://n8n.example.com/x", "https://a:b@n8n.example.com/x", "nonsense"]) expect(() => checkPushUrl(bad)).toThrow();
  });
});
