/**
 * «قائمة»: one dense row for each task — name · who · when · the last run's result · state — and the sort: الأقرب وقتاً (what goes or waits now, then the nearest moment still ahead today) · الاسم · الحالة (the order of the board's columns). Pure.
 */
import { STATE_WORDS } from "@/core/state-word";
import { atWords } from "../live";
import type { TasksMapped } from "../types";
import { colIndex, colOf, momentsByJob, msOf, rowsOf, type ColId, type Row } from "./model";

export const SORTS = [
  { id: "soon", label: "الأقرب وقتاً" },
  { id: "name", label: "الاسم" },
  { id: "state", label: "الحالة" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];
export const parseSort = (v: unknown): SortId => (SORTS.some((s) => s.id === v) ? (v as SortId) : "soon");

export interface ListRow extends Row {
  col: ColId;
  /** «اشتغلت 08:14» — the word of the last run and when; «—» when it never ran */
  last: string;
  /** the result line of that run, when the day knows it */
  result: string | null;
  /** the nearest moment still ahead today (ms), else null */
  nextMs: number | null;
  /** «15:00» */
  nextTime: string | null;
}

export function buildList(data: Pick<TasksMapped, "tasks" | "extra" | "day">, o: { q?: string; sort?: SortId; now?: Date } = {}): ListRow[] {
  const now = o.now ?? new Date();
  const nowMs = now.getTime();
  const mine = momentsByJob(data.day);
  const rows: ListRow[] = rowsOf(data, o.q ?? "").map((r) => {
    const ms = mine.get(r.t.id) ?? [];
    const ahead = ms.find((m) => m.state === "next" && msOf(m) >= nowMs);
    const when = r.x.state ? atWords(r.x.at, now) : undefined;
    return { ...r, col: colOf(r.t, ms, r.x.state), last: r.x.state && when ? `${STATE_WORDS[r.x.state].word} ${when}` : "—", result: r.x.runId ? (ms.find((m) => m.runId === r.x.runId)?.line ?? null) : null, nextMs: ahead ? msOf(ahead) : null, nextTime: ahead?.time ?? null };
  });
  return sortRows(rows, o.sort ?? "soon");
}

export function sortRows(rows: readonly ListRow[], sort: SortId): ListRow[] {
  const name = (a: ListRow, b: ListRow) => a.t.n.localeCompare(b.t.n, "ar");
  // what goes or waits now is first; then the nearest moment ahead; a switched-off task and a task with no moment today are last
  const soon = (r: ListRow): number => (r.col === "run" || r.col === "stuck" || r.col === "decision" ? -1 : r.col === "paused" ? Number.MAX_SAFE_INTEGER : (r.nextMs ?? Number.MAX_SAFE_INTEGER - 1));
  const cmp = sort === "name" ? name : sort === "state" ? (a: ListRow, b: ListRow) => colIndex(a.col) - colIndex(b.col) || name(a, b) : (a: ListRow, b: ListRow) => Math.sign(soon(a) - soon(b)) || name(a, b);
  return [...rows].sort(cmp);
}
