/**
 * THE VIEWS OF THE TASKS SCREEN — what they share (P7). Five ways to look at the SAME tasks (`TasksMapped`, what `mapTasks` hands the screen): the cards (the mockup's own list), a day on a time axis, the lanes of each doer, a board of
 * states and a dense list. Everything here is pure: the choice of the view (`?v=`), the name search, and the one rule that says which column of the board a task stands in (the list's «الحالة» sort reads the same rule).
 */
import { STATE_WORDS, wordOf, type WordState } from "@/core/state-word";
import type { DayMoment, CardExtra, TasksMapped } from "../types";
import type { Task } from "../../types";

export const VIEW_IDS = ["cards", "timeline", "doer", "board", "list", "wheel"] as const;
export type ViewId = (typeof VIEW_IDS)[number];
export const DEFAULT_VIEW: ViewId = "cards";
/** what each view is called (Jordanian / Syrian, simple) and its icon in the sprite */
export const VIEWS: readonly { id: ViewId; label: string; icon: string; q: string }[] = [
  { id: "cards", label: "بطاقات", icon: "stack", q: "" },
  { id: "timeline", label: "خط زمني", icon: "clock", q: "timeline" },
  { id: "doer", label: "حسب المسؤول", icon: "users-three", q: "doer" },
  { id: "board", label: "لوحة الحالات", icon: "kanban", q: "board" },
  { id: "list", label: "قائمة", icon: "rows", q: "list" },
  { id: "wheel", label: "عجل دوّار", icon: "globe", q: "wheel" },
];

/** `?v=timeline|doer|board|list|wheel` → the view; anything else (or nothing) is the cards. */
export function parseView(v: unknown): ViewId {
  const x = Array.isArray(v) ? v[0] : v;
  return VIEW_IDS.includes(x as ViewId) ? (x as ViewId) : DEFAULT_VIEW;
}
/** The value written in the address: the cards are the default, so they carry no `?v=` at all. */
export const viewParam = (v: ViewId): string | null => VIEWS.find((x) => x.id === v)?.q || null;

export const VIEW_STORE_KEY = "lego.tasks.view";

// ───────────── the search by name ─────────────

/** The name as the search reads it: no diacritics, no tatweel, the alef / ya / ta-marbuta written one way, lower case — so «مهمه» finds «مهمة». */
export function fold(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .trim();
}
export const matches = (name: string, q: string): boolean => {
  const f = fold(q);
  return !f || fold(name).includes(f);
};

/** A task with the real state it moves with (every view lists these). */
export interface Row {
  t: Task;
  x: CardExtra;
}

/** The tasks (that have their state) whose name has the words of `q`, in the order the list has them. */
export function rowsOf(data: Pick<TasksMapped, "tasks" | "extra">, q = ""): Row[] {
  const out: Row[] = [];
  for (const t of data.tasks) {
    const x = data.extra[t.id];
    if (x && matches(t.n, q)) out.push({ t, x });
  }
  return out;
}

// ───────────── the day of each task ─────────────

/** The moments of today by job (the array is in time order, as `buildDayBoard` has them). */
export function momentsByJob(day: readonly DayMoment[] | undefined): Map<string, DayMoment[]> {
  const by = new Map<string, DayMoment[]>();
  for (const m of day ?? []) (by.get(m.jobKey) ?? by.set(m.jobKey, []).get(m.jobKey)!).push(m);
  return by;
}
export const msOf = (m: Pick<DayMoment, "at">): number => Date.parse(m.at);

// ───────────── the column a task stands in ─────────────

export const COLS = [
  // v7 · 1-B: what waits for the owner's decision is its own column, in his word — never with the stuck ones
  { id: "decision", title: "بانتظار قرارك", hint: "" },
  { id: "stuck", title: "واقفة", hint: "بدها حدا" },
  { id: "run", title: "شغّالة هلق", hint: "" },
  { id: "missed", title: "فاتت", hint: "" },
  { id: "next", title: "جاية اليوم", hint: "" },
  { id: "done", title: "خلصت اليوم", hint: "" },
  { id: "later", title: "مش اليوم", hint: "ما إلها موعد باليوم" },
  { id: "paused", title: "موقّفة", hint: "" },
] as const;
export type ColId = (typeof COLS)[number]["id"];
export const colIndex = (id: ColId): number => COLS.findIndex((c) => c.id === id);

/**
 * The column of a task, by what the REAL state says (nothing is guessed): a switched-off task is `paused`; a run that goes is `run`; a run that waits or stopped (a decision, a step that failed, a lost one) is `stuck`; a task whose moment
 * today passed with nothing coming of it (and no later one that finished) is `missed`; one with a moment still ahead is `next`; one that finished a moment today is `done`; the rest has no moment today (`later`).
 */
export function colOf(t: Pick<Task, "on" | "live">, mine: readonly DayMoment[], state?: WordState | null): ColId {
  if (!t.on) return "paused";
  const lv = t.live ?? { s: "none" as const };
  if (state === "approval") return "decision";
  if (lv.s === "run") return "run";
  if (mine.some((m) => m.state === "run")) return "run";
  if (lv.s === "wait" || (lv.s === "stop" && lv.note !== "فاتت")) return "stuck";
  if (mine.some((m) => m.state === "approval")) return "decision";
  if (mine.some((m) => m.state === "stuck" || m.state === "queued" || m.state === "fail" || m.state === "lost")) return "stuck";
  const lastDone = Math.max(-Infinity, ...mine.filter((m) => m.state === "done").map(msOf));
  if (lv.s === "stop" || mine.some((m) => m.state === "missed" && msOf(m) > lastDone)) return "missed";
  if (mine.some((m) => m.state === "next")) return "next";
  if (mine.some((m) => m.state === "done")) return "done";
  return "later";
}

/** The word of a moment's state, as the day board says it (the same dictionary), with the words the cards use for a running one. */
export function momentWord(state: WordState): string {
  if (state === "run") return "شغّالة هلق";
  return (state === "queued" ? wordOf("queued") : STATE_WORDS[state]).word;
}
