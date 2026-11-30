/**
 * WORKSPACE W2 (D132): a person's task is its Workspace card. A move made here is one request, in the person's name when they are matched; Workspace's refusal
 * puts it back and is never retried; a server error is tried again with the same key; a change made there is applied once; the log and the numbers are read and
 * kept nowhere; and with the old key everything goes on as before.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ db: null as any, settings: {} as Record<string, any>, audits: [] as unknown[][], events: [] as unknown[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] ?? {}, setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.audits.push(a) }));
vi.mock("@/server/triggers", () => ({ fireEvent: async (e: unknown) => void h.events.push(e) }));

import { logLine, moveRefusal, nextCursorOf, NO_CURSOR, readCard, sinceOf, stageOfCard } from "@/core/workspace-w2";
import { boardCards, cardLog, forgetDoorCache, linkCard, peopleStats, pullChanges, sendMove } from "@/server/workspace-w2";
import { saveSetup, SetupSave, teamNumbers } from "@/server/workspace-setup";
import type { DoorDeps } from "@/server/workspace";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const MAP = { boardId: "board1", columns: { new: "colTodo", doing: "colDoing", done: "colDone" } };
const card = (over: Row = {}) => ({ id: "card1", number: 7, title: "عنوان تجريبي", status: "open", column: { id: "colDoing", name: "Doing" }, ...over });
const stats = { data: { window: {}, people: [{ id: "wsUser1", name: "Person One", completed: 3, open: 2, overdue: 1, completedOnTimePercent: null, link: "https://workspace.example/owner/people/wsUser1" }] } };

interface Sent {
  method: string;
  path: string;
  key: string | null;
  body: Row | null;
}
function door(answers: (s: Sent) => [number, unknown] | undefined = () => undefined) {
  const sent: Sent[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const s: Sent = { method: init.method!, path: url.replace("https://workspace.example", ""), key: headers.get("idempotency-key"), body: init.body ? (JSON.parse(String(init.body)) as Row) : null };
    sent.push(s);
    const a = answers(s) ?? (s.path.startsWith("/api/v1/people/stats") ? ([200, stats] as [number, unknown]) : ([200, { data: card() }] as [number, unknown]));
    return new Response(JSON.stringify(a[1]), { status: a[0] });
  }) as unknown as typeof fetch;
  const d: DoorDeps = { cfg: { base: "https://workspace.example", token: `key-${Math.random()}`, boardId: null }, fetch: f };
  return { d, sent, moves: () => sent.filter((s) => s.path.endsWith("/move")) };
}
const forbidden: [number, unknown] = [403, { error: { code: "door.forbidden" } }];
const task = (over: Row = {}) => h.db.task.create({ data: { id: "t1", title: "x", status: "new", assignee: "p1", wsId: "card1", ...over } });
const user = { type: "user" as const, id: "u1" };

beforeEach(async () => {
  forgetDoorCache();
  h.audits.length = 0;
  h.events.length = 0;
  h.settings = { "workspace.map": MAP };
  for (const t of ["task", "actor", "setting"]) await h.db[t].deleteMany();
  await h.db.actor.create({ data: { key: "p1", name: "واحد", kind: "person", userId: "u1", wsUserId: "wsUser1" } });
});

describe("the rules — pure", () => {
  it("a card's stage: finished is «خلص», else its column; an unmapped column keeps the stage, except «خلص»", () => {
    expect(stageOfCard(MAP, card({ status: "done" }), "new")).toBe("done");
    expect(stageOfCard(MAP, card(), "new")).toBe("doing");
    expect(stageOfCard(MAP, card({ column: { id: "other", name: null } }), "stalled")).toBe("stalled");
    expect(stageOfCard(MAP, card({ column: { id: "other", name: null } }), "done")).toBe("new");
  });
  it("the next read starts a minute before the newest line, and keeps that minute's ids", () => {
    expect(sinceOf(NO_CURSOR, NOW)).toBe("2026-11-23T12:00:00.000Z");
    const next = nextCursorOf(NO_CURSOR, [
      { id: "a", at: "2026-11-30T10:00:00.000Z", card: readCard(card())! },
      { id: "b", at: "2026-11-30T11:00:00.000Z", card: readCard(card())! },
    ]);
    expect(next).toEqual({ lastAt: "2026-11-30T11:00:00.000Z", seen: [{ id: "b", at: "2026-11-30T11:00:00.000Z" }] });
    expect(sinceOf(next, NOW)).toBe("2026-11-30T10:59:00.000Z");
  });
  it("refusals in the owner's words; an unknown event is not a line", () => {
    expect(moveRefusal(422, "door.validation_failed", ["السعر"])).toContain("السعر");
    expect(moveRefusal(403, "door.forbidden")).toContain("ما بيسمحلك");
    expect(logLine({ id: "1", at: NOW.toISOString(), event: "task.moved", actor: { name: "P" }, from: { name: "A" }, to: { name: null } })).toMatchObject({ who: "P", text: "انتقل من «A» لـ «عمود انمسح»" });
    expect(logLine({ id: "2", at: NOW.toISOString(), event: "task.something_new" })).toBeNull();
  });
});

describe("a move made here", () => {
  it("is ONE request, with the column of the stage and the matched person", async () => {
    const x = door();
    expect(await sendMove(await task(), "doing", user, x.d)).toEqual({ kind: "moved" });
    expect(x.moves()).toHaveLength(1);
    expect(x.moves()[0]).toMatchObject({ method: "POST", path: "/api/v1/tasks/card1/move", body: { columnId: "colDoing", actorUserId: "wsUser1" } });
    expect(x.moves()[0]!.key).toMatch(/^mb:move:/);
  });
  it("leaves the name out for somebody who is not matched", async () => {
    const x = door();
    await sendMove(await task(), "doing", { type: "user", id: "u2" }, x.d);
    expect(x.moves()[0]!.body).toEqual({ columnId: "colDoing" });
  });
  it("NEGATIVE: a 403 is final — one request, never again without the name", async () => {
    const x = door((s) => (s.path.endsWith("/move") ? forbidden : undefined));
    expect(await sendMove(await task(), "doing", user, x.d)).toMatchObject({ kind: "refused" });
    expect(x.moves()).toHaveLength(1);
  });
  it("a server error is tried once more with the SAME key", async () => {
    let n = 0;
    const x = door((s) => (s.path.endsWith("/move") && n++ === 0 ? [500, { error: { code: "door.internal" } }] : undefined));
    expect(await sendMove(await task(), "doing", user, x.d)).toEqual({ kind: "moved" });
    expect(x.moves()).toHaveLength(2);
    expect(x.moves()[0]!.key).toBe(x.moves()[1]!.key);
  });
  it("with the old key, no card or no column: nothing is sent and the task moves here only", async () => {
    const old = door((s) => (s.path.startsWith("/api/v1/people/stats") ? forbidden : undefined));
    expect(await sendMove(await task(), "doing", user, old.d)).toMatchObject({ kind: "local" });
    const x = door();
    expect(await sendMove({ id: "t2", wsId: null }, "doing", user, x.d)).toMatchObject({ kind: "local" });
    expect(await sendMove({ id: "t1", wsId: "card1" }, "stalled", user, x.d)).toMatchObject({ kind: "local" });
    expect([...old.moves(), ...x.moves()]).toEqual([]);
  });
});

describe("a change made there", () => {
  const line = (id: string, over: Row = {}) => ({ id, at: "2026-11-30T11:00:00.000Z", event: "task.completed", task: card(over) });

  it("every page is read, the task takes the card's stage once, and the same line again changes nothing", async () => {
    await task();
    const x = door((s) => {
      if (!s.path.startsWith("/api/v1/tasks/changes")) return undefined;
      return s.path.includes("cursor=n2") ? [200, { data: [line("l2", { status: "done", column: { id: "colDone", name: "Done" } })], nextCursor: null }] : [200, { data: [line("l1")], nextCursor: "n2" }];
    });
    expect(await pullChanges(x.d, NOW)).toMatchObject({ linked: true, read: 2, applied: 1 });
    expect((await h.db.task.findUnique({ where: { id: "t1" } })).status).toBe("done");
    expect(h.events).toEqual([{ kind: "card_done", id: "t1" }]);
    expect(x.sent[0]!.path).toContain("since=2026-11-23T12%3A00%3A00.000Z");
    expect(await pullChanges(x.d, NOW)).toMatchObject({ applied: 0 });
    expect(h.events).toHaveLength(1);
  });
  it("NEGATIVE: the old key reads «not linked»; a failure keeps its code and nothing else", async () => {
    expect(await pullChanges(door(() => forbidden).d, NOW)).toMatchObject({ linked: false });
    expect(await pullChanges(door(() => [422, { error: { code: "door.validation_failed" } }]).d, NOW)).toMatchObject({ problem: "door.validation_failed" });
  });
});

describe("linking, the log, the numbers", () => {
  it("one card is one task: linking reads the card first and takes its stage", async () => {
    await task({ wsId: null });
    const x = door();
    await linkCard("t1", "card1", user, x.d, NOW);
    expect(await h.db.task.findUnique({ where: { id: "t1" } })).toMatchObject({ wsId: "card1", status: "doing" });
    await task({ id: "t2", wsId: null });
    await expect(linkCard("t2", "card1", user, x.d, NOW)).rejects.toThrow("مربوط");
  });
  it("the log is read when asked and stored nowhere", async () => {
    const x = door((s) => (s.path.includes("/activity") ? [200, { data: [{ id: "a1", at: NOW.toISOString(), event: "task.completed", actor: null, to: { name: "Done" } }], nextCursor: null }] : undefined));
    expect(await cardLog("card1", x.d)).toMatchObject({ linked: true, lines: [{ text: "خلص → «Done»" }] });
    expect(h.db.setting.rows).toEqual([]);
  });
  it("a cursor whose card left the board list starts the list again, once", async () => {
    let n = 0;
    const x = door((s) => (s.path.includes("/boards/") ? (n++ === 1 ? [422, { error: { code: "door.validation_failed" } }] : [200, { data: [card()], nextCursor: n === 1 ? "c" : null }]) : undefined));
    expect(await boardCards(x.d, "board1")).toMatchObject({ ok: true, cards: [{ id: "card1" }] });
    expect(n).toBe(3);
  });
  it("the numbers are kept a few minutes only, and shown for matched people the caller may see", async () => {
    const x = door();
    const t = NOW.getTime();
    await peopleStats(x.d, t);
    await peopleStats(x.d, t + 60_000);
    expect(x.sent).toHaveLength(1);
    await peopleStats(x.d, t + 6 * 60_000);
    expect(x.sent).toHaveLength(2);
    expect(await teamNumbers(null, x.d)).toMatchObject([{ key: "p1", stats: { completed: 3, onTimePercent: null } }]);
    expect(await teamNumbers(["someone"], x.d)).toEqual([]);
  });
  it("a column map may leave stages without a column", () => {
    expect(SetupSave.safeParse({ map: { boardId: "board1", columns: { doing: "colDoing" } } }).success).toBe(true);
    expect(SetupSave.safeParse({ map: { boardId: "board1", columns: { nonsense: "colDoing" } } }).success).toBe(false);
  });
  it("NEGATIVE: a person is matched only to somebody Workspace lists, and only once", async () => {
    const x = door();
    await expect(saveSetup({ people: { p1: "stranger" } }, "u1", x.d)).rejects.toMatchObject({ status: 400 });
    await expect(saveSetup({ people: { p1: "wsUser1", p2: "wsUser1" } }, "u1", x.d)).rejects.toMatchObject({ status: 400 });
  });
});
