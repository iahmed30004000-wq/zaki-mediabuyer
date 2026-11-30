/**
 * A PERSON'S TASK IS ITS WORKSPACE CARD (Workspace's ordered prompt W2; contract workspace-door.v1 section 12), pure. The five stages here and the columns
 * there (the owner maps them once), what a change read from Workspace does to the task here, the line of the card's log in the owner's words, and what a
 * refused move says. Nothing here reads a clock, a database or the network.
 */
import { TASK_COLUMNS, type TaskColumn } from "./tasks";

export type Stage = TaskColumn;
export const STAGES = TASK_COLUMNS.map((c) => c.key) as unknown as readonly [Stage, ...Stage[]];
export const STAGE_AR = Object.fromEntries(TASK_COLUMNS.map((c) => [c.key, c.label])) as Record<Stage, string>;

export interface ColumnMap {
  boardId: string | null;
  columns: Partial<Record<Stage, string>>;
}
export const NO_MAP: ColumnMap = { boardId: null, columns: {} };

export interface Card {
  id: string;
  title: string;
  number: number | null;
  status: string;
  column: { id: string; name: string | null } | null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** The task data of the door, or null when it is not one. Unknown fields are ignored (the contract may add them). */
export function readCard(v: unknown): Card | null {
  const o = v as Record<string, unknown> | null;
  const id = str(o?.id);
  if (!o || !id) return null;
  const c = o.column as Record<string, unknown> | null | undefined;
  const columnId = str(c?.id);
  return { id, title: str(o.title) ?? "", number: typeof o.number === "number" ? o.number : null, status: str(o.status) ?? "open", column: columnId ? { id: columnId, name: str(c?.name) } : null };
}

/**
 * The stage of a task here, as its card is NOW: a finished card is «خلص»; an open one takes the stage of its column. An open card in a column nobody mapped
 * keeps the stage it has — unless that was «خلص», which it no longer is.
 */
export function stageOfCard(map: ColumnMap, card: Pick<Card, "status" | "column">, local: string): Stage {
  if (card.status === "done") return "done";
  const mapped = STAGES.find((s) => s !== "done" && map.columns[s] && map.columns[s] === card.column?.id);
  if (mapped) return mapped;
  return local === "done" || !(STAGES as readonly string[]).includes(local) ? "new" : (local as Stage);
}

export interface Change {
  id: string;
  at: string;
  card: Card;
}

export function readChange(v: unknown): Change | null {
  const o = v as Record<string, unknown> | null;
  const id = str(o?.id);
  const at = str(o?.at);
  const card = readCard(o?.task);
  return o && id && at && !Number.isNaN(Date.parse(at)) && card ? { id, at, card } : null;
}

/** Where the changes were read up to: the newest moment applied, and the lines of its last minute (they come again, on purpose). */
export interface ChangeCursor {
  lastAt: string | null;
  seen: { id: string; at: string }[];
}
export const NO_CURSOR: ChangeCursor = { lastAt: null, seen: [] };
export const OVERLAP_MS = 60_000;
/** how far back the very first read goes */
export const FIRST_READ_DAYS = 7;

export const sinceOf = (c: ChangeCursor, now: Date): string => new Date(c.lastAt ? Date.parse(c.lastAt) - OVERLAP_MS : now.getTime() - FIRST_READ_DAYS * 86_400_000).toISOString();

export function nextCursorOf(before: ChangeCursor, applied: readonly Change[]): ChangeCursor {
  const all = [...before.seen, ...applied.map((c) => ({ id: c.id, at: c.at }))];
  if (!all.length) return before;
  const lastAt = [before.lastAt, ...all.map((x) => x.at)].filter((x): x is string => !!x).sort((a, b) => Date.parse(b) - Date.parse(a))[0]!;
  const floor = Date.parse(lastAt) - OVERLAP_MS;
  return { lastAt, seen: all.filter((x) => Date.parse(x.at) >= floor).slice(-500) };
}

export const moveKey = (moveId: string): string => `mb:move:${moveId}`;

/** Why a move was refused, for the person who made it. Never the card's title. */
export function moveRefusal(status: number, code: string | undefined, missing: readonly string[] = []): string {
  if (status === 403) return "الورك سبيس ما بيسمحلك تنقل هالكرت";
  if (status === 422 && code === "door.actor_not_allowed") return "ربط اسمك بالورك سبيس غلط أو ما إلك وصول للمساحة — المالك بيصلّحه من الإعدادات ← الربط";
  if (status === 422 && missing.length) return `المشروع بيطلب تعبّي قبل «خلص»: ${missing.join("، ")}`;
  if (status === 404) return "الكرت أو العمود مش ظاهر بالورك سبيس (أو مش ظاهر إلك)";
  if (status === 429) return "الورك سبيس مشغول هلق — جرّب بعد دقيقة";
  if (status >= 500) return "الورك سبيس ما ردّ — ما انتقلت، جرّب كمان مرة";
  return `الورك سبيس رفض النقل (${code ?? status})`;
}

export interface LogLine {
  id: string;
  at: string;
  who: string | null;
  text: string;
}

const EVENT_AR: Record<string, string> = {
  "task.created": "انعمل الكرت",
  "task.completed": "خلص",
  "task.reopened": "انفتح من جديد",
  "task.updated": "تعدّل",
  "task.commented": "انكتب تعليق",
  "task.assign_requested": "انطلب تكليف",
  "task.assign_returned": "رجع التكليف",
  "task.visibility_changed": "تغيّر مين بيشوفه",
};

/** One line of the card's «السجل», or null for an event this system does not know (the contract says to ignore it). */
export function logLine(v: unknown): LogLine | null {
  const o = v as Record<string, unknown> | null;
  const id = str(o?.id);
  const at = str(o?.at);
  const event = str(o?.event);
  if (!o || !id || !at || !event) return null;
  const name = (x: unknown) => str((x as Record<string, unknown> | null)?.name) ?? "عمود انمسح";
  const text = event === "task.moved" ? `انتقل من «${name(o.from)}» لـ «${name(o.to)}»` : EVENT_AR[event] ? `${EVENT_AR[event]}${(event === "task.completed" || event === "task.reopened") && o.to ? ` → «${name(o.to)}»` : ""}` : null;
  return text ? { id, at, who: str((o.actor as Record<string, unknown> | null)?.name), text } : null;
}

export interface PersonStats {
  id: string;
  name: string;
  completed: number;
  open: number;
  overdue: number;
  onTimePercent: number | null;
  link: string | null;
}

export function readPerson(v: unknown): PersonStats | null {
  const o = v as Record<string, unknown> | null;
  const id = str(o?.id);
  if (!o || !id) return null;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
  const link = str(o.link);
  return { id, name: str(o.name) ?? "", completed: n(o.completed), open: n(o.open), overdue: n(o.overdue), onTimePercent: typeof o.completedOnTimePercent === "number" ? o.completedOnTimePercent : null, link: link && /^https:\/\//.test(link) ? link : null };
}
