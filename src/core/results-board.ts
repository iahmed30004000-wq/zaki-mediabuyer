/**
 * D239 · THE RESULTS BOARD (docs/almashhad-study/09-results-board.md §3, step B1): every task once, with its latest result, in the column that says what it needs from Ahmad. Pure — the reads are in
 * src/lib/tasks-view.ts (`loadBoard`). Nothing here guesses: a task with no run in the days the board looks back over is not on the board (it is in «كل المهام»).
 *
 * ONE ORDER DECIDES THE COLUMN, the first line that fits wins (09 §3):
 *   1. a decision is open about the task, or its latest run waits for the owner → «بانتظار قرارك», whatever the run is doing
 *   2. a danger alert on its cards, or a run that failed / was lost / stopped at a step / missed its slot / waits in the queue past its grace → «فيها مشكلة»
 *   3. a run that is going, or waits to be taken inside its grace → «شغّالة هلق»
 *   4. otherwise → «خلصت»
 * («جاية اليوم» is off by default and not built here.)
 */
import type { Lamp } from "./run-state";
import { mostUrgent, type CardState, type ResultCard } from "./result-cards";
import type { WordState } from "./state-word";

export const COLUMNS = ["decision", "problem", "running", "done"] as const;
export type BoardColumn = (typeof COLUMNS)[number];
export const COLUMN_AR: Record<BoardColumn, string> = {
  decision: "بانتظار قرارك",
  problem: "فيها مشكلة",
  running: "شغّالة هلق",
  done: "خلصت",
};

export interface BoardTask {
  key: string;
  name: string;
  number: number | null;
  domain: "ads" | "ops";
  graceMin: number;
  /** the latest run, or null: not on the board */
  run: {
    id: string;
    state: WordState;
    status: string;
    startedAt: string;
    finishedAt: string | null;
    summary: string | null;
    who: string;
    cards: ResultCard[];
  } | null;
  /** an open decision names this task */
  openDecision: boolean;
  /** the lamps of its last seven runs, oldest first */
  lamps: Lamp[];
  href: string;
}

export interface BoardCard extends BoardTask {
  column: BoardColumn;
  /** the strongest state its cards carry (a danger card makes the whole card red, a decision card gold) */
  cardState: CardState | null;
}

const MIN = 60_000;

/** A run that waits to be taken is a problem once it is past its task's grace — the moment the site's watchdog calls it stuck. */
export const queuedTooLong = (
  startedAt: string,
  graceMin: number,
  now: Date,
): boolean => now.getTime() - new Date(startedAt).getTime() > graceMin * MIN;

export function columnOf(t: BoardTask, now: Date): BoardColumn | null {
  const run = t.run;
  if (!run) return null;
  if (t.openDecision || run.state === "approval") return "decision";
  if (
    run.cards.some((c) => c.state === "danger") ||
    run.state === "fail" ||
    run.state === "lost" ||
    run.state === "missed" ||
    run.state === "stuck"
  )
    return "problem";
  if (run.state === "queued")
    return queuedTooLong(run.startedAt, t.graceMin, now)
      ? "problem"
      : "running";
  if (run.state === "run") return "running";
  return "done";
}

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
const RANK: Partial<Record<CardState, number>> = {
  danger: 2,
  needs_decision: 1,
};

/**
 * Order inside a column (09 §3): a danger first, then the longest wait, in «بانتظار قرارك»; danger first, then the newest, in «فيها مشكلة»; the earliest start first in «شغّالة هلق»; the newest first in «خلصت».
 */
export function buildBoard(
  tasks: readonly BoardTask[],
  now: Date,
  opts: { doneShown?: number } = {},
): {
  columns: {
    key: BoardColumn;
    title: string;
    cards: BoardCard[];
    hiddenCount: number;
  }[];
  total: number;
} {
  const by: Record<BoardColumn, BoardCard[]> = {
    decision: [],
    problem: [],
    running: [],
    done: [],
  };
  for (const t of tasks) {
    const column = columnOf(t, now);
    if (!column) continue;
    by[column].push({
      ...t,
      column,
      cardState: t.run ? mostUrgent(t.run.cards) : null,
    });
  }
  const start = (c: BoardCard) => time(c.run?.startedAt ?? null);
  const danger = (c: BoardCard) => (c.cardState ? (RANK[c.cardState] ?? 0) : 0);
  by.decision.sort((a, b) => danger(b) - danger(a) || start(a) - start(b));
  by.problem.sort((a, b) => danger(b) - danger(a) || start(b) - start(a));
  by.running.sort((a, b) => start(a) - start(b));
  by.done.sort((a, b) => start(b) - start(a));
  const shown = opts.doneShown ?? Infinity;
  return {
    columns: COLUMNS.map((key) => {
      const cards = by[key];
      const cut = key === "done" && cards.length > shown;
      return {
        key,
        title: COLUMN_AR[key],
        cards: cut ? cards.slice(0, shown) : cards,
        hiddenCount: cut ? cards.length - shown : 0,
      };
    }),
    total: COLUMNS.reduce((n, k) => n + by[k].length, 0),
  };
}

// ───────────────────────────── the timeline (09 §4) ─────────────────────────────

export interface TimelineRun {
  id: string;
  jobKey: string;
  jobName: string;
  status: string;
  startedAt: string;
  summary: string | null;
  href: string;
}
export interface DayBar {
  day: string; // YYYY-MM-DD in the site's day
  good: number;
  problem: number;
  other: number;
}

const GOOD = new Set(["ok"]);
const PROBLEM = new Set(["failed", "lost", "missed"]);

/** `dayOf` turns a time into the site's day key (Asia/Amman). The week's bars: how each day's runs ended. */
export function weekBars(
  runs: readonly Pick<TimelineRun, "status" | "startedAt">[],
  days: readonly string[],
  dayOf: (iso: string) => string,
): DayBar[] {
  const bars = new Map(
    days.map((d) => [d, { day: d, good: 0, problem: 0, other: 0 }]),
  );
  for (const r of runs) {
    const b = bars.get(dayOf(r.startedAt));
    if (!b) continue;
    if (GOOD.has(r.status)) b.good++;
    else if (PROBLEM.has(r.status)) b.problem++;
    else b.other++;
  }
  return [...bars.values()];
}

/** The chosen day hour by hour, the newest hour first (the hour is the site's, from `hourOf`). */
export function dayByHour(
  runs: readonly TimelineRun[],
  day: string,
  dayOf: (iso: string) => string,
  hourOf: (iso: string) => number,
): { hour: number; runs: TimelineRun[] }[] {
  const hours = new Map<number, TimelineRun[]>();
  for (const r of runs) {
    if (dayOf(r.startedAt) !== day) continue;
    const h = hourOf(r.startedAt);
    const list = hours.get(h);
    if (list) list.push(r);
    else hours.set(h, [r]);
  }
  return [...hours.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([hour, list]) => ({
      hour,
      runs: list.sort((a, b) => time(b.startedAt) - time(a.startedAt)),
    }));
}
