/**
 * T9 · D168: every run that ends moves its task's card (D134, tests/workspace-jobs.test.ts) AND leaves a short comment on it. The door's comment point is not in its contract yet, so «ما عنده» (404/405/501)
 * is said once, asked again after six hours, and nothing is invented. A run is commented once, with one stable key; a line with customer data is dropped; a failure is retried, a refusal is not.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ db: null as any, settings: {} as Record<string, any> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] ?? {} }));
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/triggers", () => ({ fireEvent: async () => undefined }));

import { COMMENT_RETRY_MS, runComment } from "@/core/workspace-publish";
import { commentJobRuns, moveJobCards } from "@/server/workspace-jobs";
import type { DoorDeps } from "@/server/workspace";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const ago = (m: number) => new Date(NOW.getTime() - m * 60_000);
let sent: { path: string; key: string | null; body: Row }[] = [];
let answer: { status: number; code?: string } = { status: 200 };
const door: DoorDeps = {
  cfg: { base: "https://workspace.example", token: "key-example", boardId: null },
  fetch: (async (url: string, init: RequestInit) => {
    sent.push({ path: url.replace("https://workspace.example", ""), key: new Headers(init.headers).get("idempotency-key"), body: JSON.parse(String(init.body)) as Row });
    return new Response(JSON.stringify(answer.status === 200 ? { data: { id: "c" } } : { error: { code: answer.code ?? "door.x" } }), { status: answer.status });
  }) as unknown as typeof fetch,
};
const job = (id: string, over: Row = {}) => h.db.workflow.create({ data: { id, key: id, name: id, wsCardId: `card-${id}`, kind: "recurring", archivedAt: null, ...over } });
const run = (id: string, workflowId: string, status: string, finishedAt: Date, summary: string | null = null) => h.db.workflowRun.create({ data: { id, workflowId, ref: id, status, finishedAt, summary, wsCard: null } });
const mark = async (id: string) => (await h.db.workflowRun.findUnique({ where: { id } })).wsComment;
const comments = () => sent.filter((s) => s.path.endsWith("/comments"));

beforeEach(async () => {
  sent = [];
  answer = { status: 200 };
  h.settings = { "workspace.jobs": { boardId: "b", done: "colDone", planned: "colPlan", since: ago(120).toISOString() } };
  for (const t of ["workflow", "workflowRun", "setting"]) await h.db[t].deleteMany();
});

describe("the words on the card", () => {
  const no = () => false;
  it("a success says what happened, when, and the run's own line; a failure says so too", () => {
    expect(runComment({ status: "ok", summary: "لقينا 4 منتجات", finishedAt: new Date("2026-11-30T11:05:00Z") }, no)).toBe("✅ خلصت 14:05: لقينا 4 منتجات");
    expect(runComment({ status: "failed", summary: "الخطوة 2 رجعت خطأ", finishedAt: new Date("2026-11-30T11:05:00Z") }, no)).toBe("⚠️ فشلت 14:05: الخطوة 2 رجعت خطأ");
    expect(runComment({ status: "missed", summary: null, finishedAt: null }, no)).toBe("⚠️ فاتت");
    expect(runComment({ status: "running", summary: "x", finishedAt: null }, no)).toBeNull();
  });
  it("a line with private data is dropped (the card still says what happened); a long line is cut", () => {
    expect(runComment({ status: "ok", summary: "الزبون 0791234567", finishedAt: null }, (t) => /\d{9}/.test(t))).toBe("✅ خلصت");
    expect(runComment({ status: "ok", summary: "س".repeat(900), finishedAt: null }, no)!.length).toBeLessThanOrEqual(400);
  });
});

describe("the card moves AND gets a comment", () => {
  it("a success moves the card to «خلصت» and writes a comment on it — each once, each with its own stable key", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3), "لقينا 4 منتجات");
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 1 });
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 1, failed: 0 });
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0 });
    expect(sent.map((s) => [s.path, s.key])).toEqual([
      ["/api/v1/tasks/card-a/move", "mb:move:run-r1-done"],
      ["/api/v1/tasks/card-a/comments", "mb:comment:run-r1"],
    ]);
    expect(comments()[0]!.body).toEqual({ text: expect.stringContaining("خلصت") });
    expect(comments()[0]!.body.text).toContain("لقينا 4 منتجات");
    expect(await mark("r1")).toBe("done");
  });

  it("a failed run moves nothing but still comments: the card says it failed", async () => {
    await job("a");
    await run("r1", "a", "failed", ago(3), "الخطوة 2 رجعت خطأ");
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 0 });
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 1 });
    expect(sent.map((s) => s.path)).toEqual(["/api/v1/tasks/card-a/comments"]);
    expect(comments()[0]!.body.text).toContain("فشلت");
  });

  it("a private line is not written on the card", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3), "الزبون 0791234567 رد");
    await commentJobRuns(door, NOW);
    expect(comments()[0]!.body.text).not.toContain("0791234567");
  });

  it("NEGATIVE: nothing before the owner set the cards up, no run that ended before it, no task without a card, no run still going", async () => {
    await job("a");
    await job("n", { wsCardId: null });
    await run("early", "a", "ok", ago(200));
    await run("nocard", "n", "ok", ago(3));
    await run("going", "a", "running", ago(2));
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0 });
    h.settings["workspace.jobs"] = {};
    await run("late", "a", "ok", ago(1));
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0 });
    expect(sent).toEqual([]);
  });
});

describe("the door has no comment point yet, or it is down", () => {
  it("404 / 405 / 501 from the comment path: said once as «unsupported», nothing is written on any run, asked again only after six hours", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = { status: 501 };
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0, unsupported: true });
    expect(await mark("r1")).toBeFalsy();
    expect(sent).toHaveLength(1);
    // not asked again within the six hours
    expect(await commentJobRuns(door, new Date(NOW.getTime() + COMMENT_RETRY_MS - 60_000))).toMatchObject({ unsupported: true });
    expect(sent).toHaveLength(1);
    // after: asked again, and now the door has it — the run that waited is commented
    answer = { status: 200 };
    expect(await commentJobRuns(door, new Date(NOW.getTime() + COMMENT_RETRY_MS + 60_000))).toMatchObject({ commented: 1 });
    expect(await mark("r1")).toBe("done");
  });

  it("a server error is retried with the same key and the run is left alone; a refusal of the card is written down and not retried", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = { status: 500 };
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0, failed: 1 });
    expect(await mark("r1")).toBeFalsy();
    answer = { status: 200 };
    await commentJobRuns(door, NOW);
    expect(sent.map((s) => s.key)).toEqual(["mb:comment:run-r1", "mb:comment:run-r1"]);
    await run("r2", "a", "ok", ago(2));
    answer = { status: 404, code: "task.not_found" };
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0, failed: 1, problem: "task.not_found" });
    expect(await mark("r2")).toBe("no:404");
    const before = sent.length;
    await commentJobRuns(door, NOW);
    expect(sent.length).toBe(before);
  });
});
