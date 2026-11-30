/**
 * THE WORK EXTENSION OF THE WORKSPACE DOOR (prompt W2; contract section 12). A person's task here is its Workspace card: a move made here is sent there (one
 * request, in the person's name when they are linked), a change made there is read every round and applied here, and the card's log and the people numbers are
 * read when somebody looks — never kept. A token made before the extension answers 403 to all of it: that is «not linked yet», and everything goes on as it did.
 */
import { randomUUID } from "node:crypto";
import { NO_CURSOR, NO_MAP, moveKey, moveRefusal, nextCursorOf, logLine, readCard, readChange, readPerson, sinceOf, stageOfCard, type Card, type Change, type ChangeCursor, type ColumnMap, type LogLine, type PersonStats, type Stage } from "@/core/workspace-w2";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { getSetting } from "./settings";
import { fireEvent } from "./triggers";
import { realDoorDeps, type DoorDeps } from "./workspace";

export interface Door {
  ok: boolean;
  status: number;
  code?: string;
  missing: string[];
  data: Record<string, unknown> | null;
  list: unknown[];
  nextCursor: string | null;
  retryAfter: number | null;
}

/** One call of the door. Never throws; the token stays here; of a failure only the status, the code and the names of the missing fields are kept. */
export async function call(d: DoorDeps, method: "GET" | "POST", path: string, body?: unknown, key?: string): Promise<Door> {
  const none: Door = { ok: false, status: 599, missing: [], data: null, list: [], nextCursor: null, retryAfter: null };
  let res: Response;
  try {
    res = await d.fetch(`${d.cfg.base}${path}`, {
      method,
      headers: { authorization: `Bearer ${d.cfg.token}`, accept: "application/json", "user-agent": "ZakiMediaBuyer/1", ...(body !== undefined ? { "content-type": "application/json", "idempotency-key": key ?? "" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return none;
  }
  const json = (await res.json().catch(() => null)) as { data?: unknown; nextCursor?: unknown; error?: { code?: unknown; details?: { missing?: unknown } } } | null;
  const wait = Number(res.headers.get("retry-after"));
  const data = json?.data;
  const missing = json?.error?.details?.missing;
  return {
    ok: res.ok,
    status: res.status,
    code: typeof json?.error?.code === "string" ? json.error.code : undefined,
    missing: Array.isArray(missing) ? missing.filter((x): x is string => typeof x === "string").slice(0, 10) : [],
    data: data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null,
    list: Array.isArray(data) ? data : [],
    nextCursor: typeof json?.nextCursor === "string" ? json.nextCursor : null,
    retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null,
  };
}

const PROBE_MS = 5 * 60_000;
let probe: { at: number; token: string; ok: boolean } | null = null;
let people: { at: number; token: string; rows: PersonStats[] } | null = null;
/** after a 429 nothing is asked before this moment */
let quietUntil = 0;

/** Forget what was read (after the owner saves a new key, and in tests). */
export function forgetDoorCache(): void {
  probe = null;
  people = null;
  quietUntil = 0;
}

const quiet = (r: Door, now: number) => {
  if (r.status === 429) quietUntil = now + (r.retryAfter ?? 60) * 1000;
};

/**
 * The people numbers, kept a few minutes. It is also how this system knows the token holds the extension: `false` = the token is the old one (403) or
 * there is no door; `null` = Workspace did not say (down, busy).
 */
export async function peopleStats(d: DoorDeps | null = realDoorDeps(), now = Date.now()): Promise<{ linked: boolean | null; rows: PersonStats[] }> {
  if (!d) return { linked: false, rows: [] };
  if (people && people.token === d.cfg.token && now - people.at < PROBE_MS) return { linked: true, rows: people.rows };
  if (probe && probe.token === d.cfg.token && !probe.ok && now - probe.at < PROBE_MS) return { linked: false, rows: [] };
  if (now < quietUntil) return { linked: null, rows: [] };
  const r = await call(d, "GET", "/api/v1/people/stats");
  quiet(r, now);
  if (r.ok) {
    const rows = (Array.isArray(r.data?.people) ? (r.data.people as unknown[]) : []).map(readPerson).filter((p): p is PersonStats => !!p);
    people = { at: now, token: d.cfg.token, rows };
    probe = { at: now, token: d.cfg.token, ok: true };
    return { linked: true, rows };
  }
  if (r.status === 403) {
    probe = { at: now, token: d.cfg.token, ok: false };
    return { linked: false, rows: [] };
  }
  return { linked: null, rows: [] };
}

export const columnMap = async (): Promise<ColumnMap> => ({ ...NO_MAP, ...((await getSetting("workspace.map")) as Partial<ColumnMap>) });

export type MoveOutcome =
  /** Workspace moved it */
  | { kind: "moved" }
  /** nothing to send: the task has no card, the stage has no column, or the key is the old one */
  | { kind: "local"; why: string }
  /** Workspace said no (or did not answer): the task stays where it was */
  | { kind: "refused"; why: string };

/** The Workspace id of whoever made the move, or null: a person who is not linked is left out, never guessed by name. */
async function wsUserOf(actor: Actor): Promise<string | null> {
  if (actor.type !== "user" || !actor.id) return null;
  const a = await db.actor.findUnique({ where: { userId: actor.id }, select: { wsUserId: true } });
  return a?.wsUserId ?? null;
}

/** One move made here, sent once. A server error is tried again at once with the same key; any other refusal is final. */
export async function sendMove(task: { id: string; wsId: string | null }, stage: Stage, actor: Actor, d: DoorDeps | null = realDoorDeps()): Promise<MoveOutcome> {
  if (!d || !task.wsId) return { kind: "local", why: "المهمة ما إلها كرت" };
  const map = await columnMap();
  const columnId = map.columns[stage];
  if (!columnId) return { kind: "local", why: "المرحلة ما إلها عمود" };
  const state = await peopleStats(d);
  if (state.linked === false) return { kind: "local", why: "المفتاح لسا القديم" };
  const who = await wsUserOf(actor);
  const moveId = randomUUID();
  const body = { columnId, ...(who ? { actorUserId: who } : {}) };
  const path = `/api/v1/tasks/${encodeURIComponent(task.wsId)}/move`;
  let r = await call(d, "POST", path, body, moveKey(moveId));
  if (r.status >= 500) r = await call(d, "POST", path, body, moveKey(moveId));
  quiet(r, Date.now());
  await audit(actor, "task.workspace.move", { type: "task", id: task.id }, { after: { move: moveId, column: columnId, as: who ? "person" : "token", status: r.status, ...(r.code ? { code: r.code } : {}) } });
  if (r.ok) return { kind: "moved" };
  return { kind: "refused", why: moveRefusal(r.status, r.code, r.missing) };
}

export interface ChangesResult {
  linked: boolean;
  read: number;
  applied: number;
  /** the code of the failure that stopped the read, when one did */
  problem?: string;
}

const PAGES = 20;
const CURSOR_KEY = "workspace.cursor";

/** What changed in Workspace since the last read, applied to the tasks that are those cards. The same line twice changes nothing. */
export async function pullChanges(d: DoorDeps, now = new Date()): Promise<ChangesResult> {
  const out: ChangesResult = { linked: true, read: 0, applied: 0 };
  if (now.getTime() < quietUntil) return { ...out, problem: "door.rate_limited" };
  const stored = await db.setting.findUnique({ where: { key: CURSOR_KEY } });
  const cursor = { ...NO_CURSOR, ...((stored?.value ?? {}) as Partial<ChangeCursor>) };
  const seen = new Set(cursor.seen.map((s) => s.id));
  const fresh: Change[] = [];
  let query = `since=${encodeURIComponent(sinceOf(cursor, now))}`;
  for (let page = 0; page < PAGES; page++) {
    const r = await call(d, "GET", `/api/v1/tasks/changes?${query}&limit=100`);
    quiet(r, now.getTime());
    if (r.status === 403) return { ...out, linked: false };
    if (!r.ok) return { ...out, problem: r.code ?? String(r.status) };
    const lines = r.list.map(readChange).filter((c): c is Change => !!c);
    out.read += lines.length;
    fresh.push(...lines.filter((c) => !seen.has(c.id)));
    if (!r.nextCursor) break;
    query = `cursor=${encodeURIComponent(r.nextCursor)}`;
  }
  const map = await columnMap();
  // oldest first, and each line carries the card as it is now: the last one per card is enough
  const latest = new Map(fresh.map((c) => [c.card.id, c.card]));
  for (const [wsId, card] of latest) {
    if (await applyCard(wsId, card, map, now)) out.applied++;
  }
  const next = nextCursorOf(cursor, fresh);
  // where the reading stands is a bookmark, not a setting somebody chose: one row, updated in place
  if (JSON.stringify(next) !== JSON.stringify(cursor)) await db.setting.upsert({ where: { key: CURSOR_KEY }, create: { key: CURSOR_KEY, value: next as never }, update: { value: next as never } });
  return out;
}

/** The task of a card takes the card's stage. True when something changed here. */
async function applyCard(wsId: string, card: Card, map: ColumnMap, now: Date): Promise<boolean> {
  const t = await db.task.findUnique({ where: { wsId } });
  if (!t || t.archivedAt) return false;
  const stage = stageOfCard(map, card, t.status);
  if (stage === t.status) return false;
  await db.task.update({ where: { id: t.id }, data: { status: stage, wsSyncedAt: now, wsError: null } });
  await audit({ type: "system", id: "workspace.sync" }, "task.workspace.change", { type: "task", id: t.id }, { before: { status: t.status }, after: { status: stage, remote: wsId } });
  // «لما كرت انعلّم منجز» — a job that waits for it starts (the same card is the same run, never twice)
  if (stage === "done") await fireEvent({ kind: "card_done", id: t.id }, now).catch(() => undefined);
  return true;
}

/** The card's «السجل», read now. */
export async function cardLog(wsId: string, d: DoorDeps | null = realDoorDeps()): Promise<{ linked: boolean; lines: LogLine[]; why?: string }> {
  if (!d) return { linked: false, lines: [] };
  const r = await call(d, "GET", `/api/v1/tasks/${encodeURIComponent(wsId)}/activity?limit=50`);
  if (r.status === 403) return { linked: false, lines: [] };
  if (!r.ok) return { linked: true, lines: [], why: r.status === 404 ? "الكرت مش ظاهر لهالمفتاح بالورك سبيس" : "ما قدرنا نقرا السجل هلق" };
  return { linked: true, lines: r.list.map(logLine).filter((l): l is LogLine => !!l) };
}

export async function boards(d: DoorDeps): Promise<{ id: string; name: string }[]> {
  const r = await call(d, "GET", "/api/v1/boards");
  return r.list.flatMap((b) => {
    const o = b as { id?: unknown; name?: unknown; project?: unknown };
    return typeof o.id === "string" ? [{ id: o.id, name: [o.project, o.name].filter((x) => typeof x === "string" && x).join(" — ") || o.id }] : [];
  });
}

/** The cards of one board. A cursor whose card left the list is the one refusal answered by starting over (once). */
export async function boardCards(d: DoorDeps, boardId: string): Promise<{ ok: boolean; cards: Card[] }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const cards: Card[] = [];
    let cursor: string | null = null;
    let restart = false;
    for (let page = 0; page < 5; page++) {
      const r: Door = await call(d, "GET", `/api/v1/boards/${encodeURIComponent(boardId)}/tasks?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (!r.ok && cursor && r.status === 422) {
        restart = true;
        break;
      }
      if (!r.ok) return { ok: false, cards: [] };
      cards.push(...r.list.map(readCard).filter((c): c is Card => !!c));
      cursor = r.nextCursor;
      if (!cursor) break;
    }
    if (!restart) return { ok: true, cards };
  }
  return { ok: false, cards: [] };
}

export class LinkRefused extends Error {}

/** A card that already exists in Workspace becomes this task: it is read first, one card is one task, and the task takes the card's stage. */
export async function linkCard(taskId: string, cardId: string, actor: Actor, d: DoorDeps | null = realDoorDeps(), now = new Date()): Promise<void> {
  if (!d) throw new LinkRefused("الورك سبيس مش مربوط");
  const task = await db.task.findUnique({ where: { id: taskId } });
  if (!task) throw new LinkRefused("المهمة مش موجودة");
  if (task.wsId) throw new LinkRefused("المهمة إلها كرت من قبل");
  if (await db.task.findUnique({ where: { wsId: cardId } })) throw new LinkRefused("هالكرت مربوط بمهمة تانية");
  const r = await call(d, "GET", `/api/v1/tasks/${encodeURIComponent(cardId)}`);
  const card = r.ok ? readCard(r.data) : null;
  if (!card) throw new LinkRefused("ما قدرنا نقرا الكرت من الورك سبيس");
  await db.task.update({ where: { id: taskId }, data: { wsId: card.id, wsSyncedAt: now, wsError: null } });
  await audit(actor, "task.workspace.link", { type: "task", id: taskId }, { after: { remote: card.id } });
  await applyCard(card.id, card, await columnMap(), now);
}
