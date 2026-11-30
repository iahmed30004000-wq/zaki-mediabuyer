/**
 * D134: the card of a recurring task follows its runs. A success moves it to «خلصت» and the next round takes it back; a failure moves nothing; a one-time task
 * stays; nothing moves before the owner picked the columns, nor for a run that ended before; a refusal is not retried, a server error is.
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

import { moveJobCards } from "@/server/workspace-jobs";
import type { DoorDeps } from "@/server/workspace";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const ago = (m: number) => new Date(NOW.getTime() - m * 60_000);
let sent: { path: string; key: string | null; body: Row }[] = [];
let answer = 200;
const door: DoorDeps = {
  cfg: { base: "https://workspace.example", token: "key-example", boardId: null },
  fetch: (async (url: string, init: RequestInit) => {
    sent.push({ path: url.replace("https://workspace.example", ""), key: new Headers(init.headers).get("idempotency-key"), body: JSON.parse(String(init.body)) as Row });
    return new Response(JSON.stringify(answer === 200 ? { data: { id: "c" } } : { error: { code: "door.x" } }), { status: answer });
  }) as unknown as typeof fetch,
};
const job = (id: string, over: Row = {}) => h.db.workflow.create({ data: { id, key: id, name: id, wsCardId: `card-${id}`, kind: "recurring", archivedAt: null, ...over } });
const run = (id: string, workflowId: string, status: string, finishedAt: Date) => h.db.workflowRun.create({ data: { id, workflowId, ref: id, status, finishedAt, wsCard: null } });
const state = async (id: string) => (await h.db.workflowRun.findUnique({ where: { id } })).wsCard;

beforeEach(async () => {
  sent = [];
  answer = 200;
  h.settings = { "workspace.jobs": { boardId: "b", done: "colDone", planned: "colPlan", since: ago(120).toISOString() } };
  for (const t of ["workflow", "workflowRun"]) await h.db[t].deleteMany();
});

describe("the card of a recurring task", () => {
  it("goes to «خلصت» on success, and back to «مجدولة» the next round — once each", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 1, returned: 0 });
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 0, returned: 1 });
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 0, returned: 0 });
    expect(sent.map((s) => [s.path, s.body.columnId, s.key])).toEqual([
      ["/api/v1/tasks/card-a/move", "colDone", "mb:move:run-r1-done"],
      ["/api/v1/tasks/card-a/move", "colPlan", "mb:move:run-r1-back"],
    ]);
    expect(sent[0]!.body).toEqual({ columnId: "colDone" });
    expect(await state("r1")).toBe("back");
  });

  it("a one-time task stays «خلصت»", async () => {
    await job("o", { kind: "once" });
    await run("r1", "o", "ok", ago(3));
    await moveJobCards(door, NOW);
    await moveJobCards(door, NOW);
    expect(sent).toHaveLength(1);
    expect(await state("r1")).toBe("stays");
  });

  it("NEGATIVE: a failed newest run moves nothing, even with an older success", async () => {
    await job("a");
    await run("old", "a", "ok", ago(60));
    await run("new", "a", "failed", ago(3));
    expect(await moveJobCards(door, NOW)).toMatchObject({ moved: 0 });
    expect(sent).toEqual([]);
  });

  it("NEGATIVE: nothing before the columns are picked, nor for a run that ended before that, nor for a task with no card", async () => {
    await job("a");
    await job("n", { wsCardId: null });
    await run("early", "a", "ok", ago(200));
    await run("nocard", "n", "ok", ago(3));
    await moveJobCards(door, NOW);
    h.settings["workspace.jobs"] = {};
    await run("late", "a", "ok", ago(1));
    await moveJobCards(door, NOW);
    expect(sent).toEqual([]);
  });

  it("a refusal is written down and not retried; a server error is tried again with the same key", async () => {
    await job("a");
    await run("r1", "a", "ok", ago(3));
    answer = 500;
    expect(await moveJobCards(door, NOW)).toMatchObject({ failed: 1 });
    expect(await state("r1")).toBeNull();
    answer = 404;
    await moveJobCards(door, NOW);
    expect(await state("r1")).toBe("no:404");
    answer = 200;
    await moveJobCards(door, NOW);
    expect(sent).toHaveLength(2);
    expect(sent[0]!.key).toBe(sent[1]!.key);
  });
});
