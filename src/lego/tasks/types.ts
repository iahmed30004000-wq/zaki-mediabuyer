/**
 * LANE P3-tasks — what `mapTasks` adds to the lead's contract (`LegoTasks`, src/lego/types.ts): the REAL state each card needs to move — the lamp of every piece, the run the card shows, whether a request for Claude is really open.
 * The lead's `Task.live` keeps the mockup's shape (`{s,i}`); this is the rest, keyed by task id (= the job's key).
 */
import type { Lamp } from "@/core/run-state";
import type { RowDecision } from "@/core/row-decision";
import type { WordState } from "@/core/state-word";
import type { LegoTasks, Trig } from "../types";

export interface CardExtra {
  /** the job's key (= `Task.id`) and its number on the map */
  key: string;
  number: number | null;
  href: string;
  /** the start in words («كل يوم، 00:35»), and whether the mockup can draw it as chips */
  trigText: string;
  trigKnown: boolean;
  trig: Trig;
  /** who carries the job out: the doer of each piece, the first five distinct keys (the strip `avsH`) */
  avs: string[];
  /** the lamp of each piece for the run the card shows (parallel to `Task.p`); `off` = nothing known */
  lamps: Lamp[];
  /** the run the card shows (a run that is going, else the latest) and its word state; null = it never ran */
  runId: string | null;
  state: WordState | null;
  /** the piece the run is on (running, or stopped / waiting), and the piece that sparks (a request for Claude is really open for the step that stopped) */
  cur: number | null;
  zap: number | null;
  claudeHandoff: boolean;
  /** the key of whoever the waiting piece waits on (`owner` for an approval) */
  waitOn: string | null;
  /** v7 · 1-B: the decision this card waits on, with its buttons (the card carries them: no trip to another page) */
  decision?: RowDecision;
  /** the run's start / end, ISO */
  at: string | null;
  /** the owner has switched the job on */
  on: boolean;
  /** the job is made of a recipe (the site's own; its steps are fixed) */
  recipe: boolean;
  /** D209 · أ: how many steps of the task have something missing (an empty word, nobody to carry it out, a doer cut off from its system) — 0: the task is ready; the badge «ناقص N» */
  gaps: number;
  /** D221: what the SHEET of this active task still lacks («ناقص: الوصف، القواعد…»), or null when it is complete: the badge «ورقة ناقصة» */
  sheetMissing: string | null;
  /** the doer who carries most of the pieces out (the first of them on a tie): the lane the task stands in on the «حسب المسؤول» view; null = no piece has a doer */
  doer?: string | null;
}

/** One moment of the working day (06:00 → 06:00, Amman) of a job: a slot it is scheduled for or a run that happened, with the ONE word of its state — what `buildDayBoard` (src/core/tasks-view.ts) says, nothing invented. */
export interface DayMoment {
  id: string;
  /** ISO of the moment */
  at: string;
  /** «19:07» */
  time: string;
  jobKey: string;
  state: WordState;
  /** the result, or why it is where it is */
  line: string | null;
  runId: string | null;
}

export interface TasksMapped extends LegoTasks {
  extra: Record<string, CardExtra>;
  /** the moments of today of every enabled job (the views «خط زمني» · «لوحة الحالات» read them); absent = none known */
  day?: DayMoment[];
  /** the clock the data was drawn at (ISO) */
  nowIso?: string;
}
