/**
 * «حسب المسؤول»: a lane for each doer — the one who carries most of a task's pieces out (`CardExtra.doer`, the same doers the cards draw as avatars). Lanes with tasks come first (the busiest first); a doer of the team with nothing says so.
 * Inside a lane the tasks that need somebody come first, then the ones that go, then the rest by name. Pure.
 */
import type { Actor } from "../../types";
import type { TasksMapped } from "../types";
import { colIndex, colOf, momentsByJob, rowsOf, type ColId, type Row } from "./model";

export interface LaneRow extends Row {
  col: ColId;
}
export interface Lane {
  key: string;
  actor: Actor | null;
  rows: LaneRow[];
  /** how many of its tasks go now · need somebody */
  run: number;
  stuck: number;
  /** v7 · 1-B: how many wait on the owner's decision (its own count, never added to the stuck ones) */
  decision: number;
}

/** The lane of a task that no piece has a doer for. */
export const NOBODY = "none";

export function buildLanes(data: Pick<TasksMapped, "tasks" | "extra" | "day" | "A">, q = ""): Lane[] {
  const mine = momentsByJob(data.day);
  const by = new Map<string, LaneRow[]>();
  for (const r of rowsOf(data, q)) {
    const key = r.x.doer ?? NOBODY;
    const row: LaneRow = { ...r, col: colOf(r.t, mine.get(r.t.id) ?? [], r.x.state) };
    (by.get(key) ?? by.set(key, []).get(key)!).push(row);
  }
  const order = (a: LaneRow, b: LaneRow) => urgency(a.col) - urgency(b.col) || a.t.n.localeCompare(b.t.n, "ar");
  const lane = (key: string, rows: LaneRow[]): Lane => ({ key, actor: data.A[key] ?? null, rows: rows.sort(order), run: rows.filter((r) => r.col === "run").length, stuck: rows.filter((r) => r.col === "stuck").length, decision: rows.filter((r) => r.col === "decision").length });
  const full = [...by].map(([k, rows]) => lane(k, rows)).sort((a, b) => (a.key === NOBODY ? 1 : 0) - (b.key === NOBODY ? 1 : 0) || b.rows.length - a.rows.length || (a.actor?.n ?? a.key).localeCompare(b.actor?.n ?? b.key, "ar"));
  // the team members with nothing: only while nobody is searching (a search shows what it found, nothing else)
  const empty = q.trim() ? [] : Object.entries(data.A).filter(([k, a]) => !by.has(k) && !a.off && k !== "site").map(([k]) => lane(k, [])).sort((a, b) => (a.actor?.n ?? a.key).localeCompare(b.actor?.n ?? b.key, "ar"));
  return [...full, ...empty];
}

/** The tasks that need somebody first, then the ones going, then the others in the order of the board's columns. */
const urgency = (c: ColId): number => (c === "decision" || c === "stuck" ? 0 : c === "run" ? 1 : 2 + colIndex(c));
