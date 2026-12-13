/**
 * THE START WATCHDOG, step H2 (D262) — pure. A task given to an agent with a due time and no «بلّشت» within N minutes of it is flagged ONCE («ما بلّشت»); one that was started and is not finished by its due time is flagged ONCE («بلّشت وما خلصت»).
 * The flag is a stamp on the task, ONE notice to the owner and, when the task is tied to a job, an offer of that job's step to the next doer in the owner's order. It never changes the task's assignee, executor or status.
 *
 * N is the owner's: empty until he types it, and while it is empty (or the hub switch of H1 is off) the guard does nothing at all. The order of the doers is his too.
 * Nothing here reads a clock or a database.
 */
import { isClaude } from "./handoff";

export interface StartWatchSettings {
  /** minutes after the due time without «بلّشت» before the flag; null = the guard is off */
  minutes: number | null;
  /** who is offered the work next, first to last; Claude (any kind) is always last */
  order: string[];
  /** when the owner switched the guard on (ISO): tasks due before it are never flagged, so switching on never raises a notice for every old task */
  since: string | null;
}
export const DEFAULT_START_WATCH: StartWatchSettings = { minutes: null, order: [], since: null };
export const MINUTES_RANGE = { min: 5, max: 1440 } as const;
const KEY = /^[a-z][a-z0-9_-]{1,30}$/;

export function startWatchOf(raw: unknown): StartWatchSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const m = typeof o.minutes === "number" && Number.isInteger(o.minutes) && o.minutes >= MINUTES_RANGE.min && o.minutes <= MINUTES_RANGE.max ? o.minutes : null;
  const order = Array.isArray(o.order) ? [...new Set(o.order.filter((k): k is string => typeof k === "string" && KEY.test(k.trim()) && isAgentKey(k.trim())).map((k) => k.trim()))].slice(0, 10) : [];
  const since = typeof o.since === "string" && !Number.isNaN(new Date(o.since).getTime()) ? new Date(o.since).toISOString() : null;
  return { minutes: m, order: [...order.filter((k) => !isClaude(k)), ...order.filter(isClaude)], since };
}

/** The actor keys of the agents a task can be given to: the guard watches only these (a person's task never gets a «بلّشت»). */
export const WATCHED_AGENTS = ["hermes", "muse", "n8n"] as const;
export const isAgentKey = (k: string | null | undefined): boolean => !!k && ((WATCHED_AGENTS as readonly string[]).includes(k) || isClaude(k));

/** Never look further back than this: switching the guard on must not raise a notice for every old task. */
export const LOOKBACK_MS = 2 * 86_400_000;
/** At most this many flags in one minute; the rest come in the next minute. */
export const MAX_FLAGS_PER_TICK = 10;

export type FlagKind = "not_started" | "not_done";
export interface WatchTask {
  id: string;
  title: string;
  status: string;
  assignee: string | null;
  dueAt: Date | null;
  startedAt: Date | null;
  doneAt: Date | null;
  archivedAt: Date | null;
  notStartedFlaggedAt: Date | null;
  notDoneFlaggedAt: Date | null;
}
export interface Flag {
  id: string;
  kind: FlagKind;
}

export function planFlags(tasks: readonly WatchTask[], s: StartWatchSettings, now: Date): Flag[] {
  if (s.minutes === null) return [];
  const out: Flag[] = [];
  const since = s.since ? new Date(s.since).getTime() : null;
  for (const t of tasks) {
    if (out.length >= MAX_FLAGS_PER_TICK) break;
    if (t.archivedAt || t.doneAt || t.status === "done" || !t.dueAt || !isAgentKey(t.assignee)) continue;
    const late = now.getTime() - t.dueAt.getTime();
    if (late > LOOKBACK_MS || (since !== null && t.dueAt.getTime() < since)) continue;
    if (!t.startedAt && t.status === "new" && !t.notStartedFlaggedAt && late >= s.minutes * 60_000) out.push({ id: t.id, kind: "not_started" });
    else if (t.startedAt && t.status === "doing" && !t.notDoneFlaggedAt && late >= 0) out.push({ id: t.id, kind: "not_done" });
  }
  return out;
}

/** Who is offered the work after the one it was given to: the next in the owner's order (null = nobody is left, or no order was typed). */
export function nextDoer(order: readonly string[], current: string | null): string | null {
  const at = order.findIndex((k) => (current ? k === current || (isClaude(k) && isClaude(current)) : false));
  const next = order[at + 1];
  return at >= 0 && next ? next : null;
}

export const FLAG_WORD: Record<FlagKind, string> = { not_started: "ما بلّشت", not_done: "بلّشت وما خلصت" };

export function noticeOf(kind: FlagKind, title: string, assigneeWord: string, minutes: number): { title: string; body: string } {
  const t = title.slice(0, 80);
  return kind === "not_started"
    ? { title: `«${t}» ما بلّشت`, body: `${assigneeWord} ما بلّش فيها من ${minutes} دقيقة بعد موعدها.` }
    : { title: `«${t}» بلّشت وما خلصت`, body: `${assigneeWord} بلّش فيها وعدّى موعدها وما قال «خلصت».` };
}
