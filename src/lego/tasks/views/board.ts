/**
 * «لوحة الحالات»: a column for each state — واقفة · شغّالة هلق · فاتت · جاية اليوم · خلصت اليوم · موقّفة, and «مش اليوم» for an enabled task that has no moment today (so no task is lost from the board). A column with no card is a thin
 * header. The column of a task is `colOf` (model.ts): the real state of its run and the moments of its day. Pure.
 */
import type { TasksMapped } from "../types";
import { COLS, colOf, momentsByJob, msOf, rowsOf, type ColId, type Row } from "./model";

export interface Column {
  id: ColId;
  title: string;
  hint: string;
  rows: Row[];
}

export function buildBoard(data: Pick<TasksMapped, "tasks" | "extra" | "day">, q = "", nowMs = Date.now()): Column[] {
  const mine = momentsByJob(data.day);
  const cols: Column[] = COLS.map((c) => ({ id: c.id, title: c.title, hint: c.hint, rows: [] }));
  // the nearest moment still ahead of a task (a task of «جاية اليوم» has one)
  const ahead = (r: Row): number => {
    const m = (mine.get(r.t.id) ?? []).find((x) => x.state === "next" && msOf(x) >= nowMs);
    return m ? msOf(m) : Number.MAX_SAFE_INTEGER;
  };
  for (const r of rowsOf(data, q)) cols.find((c) => c.id === colOf(r.t, mine.get(r.t.id) ?? [], r.x.state))!.rows.push(r);
  // «جاية اليوم»: the nearest first; the rest by name
  for (const c of cols) c.rows.sort((a, b) => (c.id === "next" ? Math.sign(ahead(a) - ahead(b)) : 0) || a.t.n.localeCompare(b.t.n, "ar"));
  return cols;
}
