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
/** what `GET …/activity` says (the card's own log) */
let activity: unknown[] = [];
const door: DoorDeps = {
  cfg: { base: "https://workspace.example", token: "key-example", boardId: null },
  fetch: (async (url: string, init: RequestInit) => {
    sent.push({ path: url.replace("https://workspace.example", ""), key: new Headers(init.headers).get("idempotency-key"), body: init.body ? (JSON.parse(String(init.body)) as Row) : {} });
    if (init.method === "GET") return new Response(JSON.stringify({ data: activity, nextCursor: null }), { status: 200 });
    return new Response(JSON.stringify(answer.status === 200 ? { data: { id: "c" } } : { error: { code: answer.code ?? "door.x" } }), { status: answer.status });
  }) as unknown as typeof fetch,
};
const job = (id: string, over: Row = {}) => h.db.workflow.create({ data: { id, key: id, name: id, wsCardId: `card-${id}`, kind: "recurring", archivedAt: null, ...over } });
const run = (id: string, workflowId: string, status: string, finishedAt: Date, summary: string | null = null) => h.db.workflowRun.create({ data: { id, workflowId, ref: id, status, finishedAt, summary, wsCard: null } });
const mark = async (id: string) => (await h.db.workflowRun.findUnique({ where: { id } })).wsComment;
const comments = () => sent.filter((s) => s.path.endsWith("/comments"));

beforeEach(async () => {
  sent = [];
  activity = [];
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
    // the answer was lost: the run is marked «retry», not forgotten and not done
    expect(await mark("r1")).toBe(`retry:${NOW.toISOString()}`);
    answer = { status: 200 };
    await commentJobRuns(door, NOW);
    // the card's activity is read first (it shows no comment), then the comment is written again with the SAME key
    expect(sent.map((s) => `${s.path.split("/").pop()}:${s.key ?? ""}`)).toEqual(["comments:mb:comment:run-r1", "activity?limit=50:", "comments:mb:comment:run-r1"]);
    expect(await mark("r1")).toBe("done");
    await run("r2", "a", "ok", ago(2));
    answer = { status: 404, code: "task.not_found" };
    expect(await commentJobRuns(door, NOW)).toMatchObject({ commented: 0, failed: 1, problem: "task.not_found" });
    expect(await mark("r2")).toBe("no:404");
    const before = sent.length;
    await commentJobRuns(door, NOW);
    expect(sent.length).toBe(before);
  });
});

describe("after a server error the card's activity is read before the comment is written again", () => {
  it("a comment already in the activity is not written twice; the run is marked done", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = { status: 500 };
    await commentJobRuns(door, NOW);
    sent = [];
    answer = { status: 200 };
    activity = [{ id: "a1", event: "task.commented", at: new Date(NOW.getTime() + 5_000).toISOString() }];
    expect(await commentJobRuns(door, new Date(NOW.getTime() + 60_000))).toMatchObject({ commented: 1 });
    expect(sent.map((s) => s.path.split("/").pop())).toEqual(["activity?limit=50"]);
    expect(await mark("r1")).toBe("done");
  });
  it("an older comment (before the try) does not count; a different event does not count", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = { status: 500 };
    await commentJobRuns(door, NOW);
    sent = [];
    answer = { status: 200 };
    activity = [
      { id: "a1", event: "task.commented", at: new Date(NOW.getTime() - 3_600_000).toISOString() },
      { id: "a2", event: "task.moved", at: new Date(NOW.getTime() + 5_000).toISOString() },
    ];
    await commentJobRuns(door, new Date(NOW.getTime() + 60_000));
    expect(sent.map((s) => s.path.split("/").pop())).toEqual(["activity?limit=50", "comments"]);
  });
  it("a first try is never preceded by an activity read", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    await commentJobRuns(door, NOW);
    expect(sent.map((s) => s.path.split("/").pop())).toEqual(["comments"]);
  });
});

describe("a 403 is the old key, said in words", () => {
  it("comments and moves say «المفتاح قديم — اعمل مفتاح جديد من توكنات الأنظمة», and the run is left for the next round", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = { status: 403, code: "door.forbidden" };
    expect(await commentJobRuns(door, NOW)).toMatchObject({ failed: 1, problem: "المفتاح قديم — اعمل مفتاح جديد من توكنات الأنظمة" });
    expect(await mark("r1")).toBeFalsy();
    expect(await moveJobCards(door, NOW)).toMatchObject({ failed: 1, problem: "المفتاح قديم — اعمل مفتاح جديد من توكنات الأنظمة" });
  });
  it("what the door is sent: only `text` for a comment and only `columnId` for a move (an extra field is a 422), with keys of the allowed shape", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    await moveJobCards(door, NOW);
    await commentJobRuns(door, NOW);
    expect(Object.keys(comments()[0]!.body)).toEqual(["text"]);
    expect(Object.keys(sent.find((s) => s.path.endsWith("/move"))!.body)).toEqual(["columnId"]);
    for (const s of sent) expect(s.key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
  });
});
