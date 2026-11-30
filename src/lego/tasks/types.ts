/**
 * LANE P3-tasks — what `mapTasks` adds to the lead's contract (`LegoTasks`, src/lego/types.ts): the REAL state each card needs to move — the lamp of every piece, the run the card shows, whether a request for Claude is really open.
 * The lead's `Task.live` keeps the mockup's shape (`{s,i}`); this is the rest, keyed by task id (= the job's key).
 */
import type { Lamp } from "@/core/run-state";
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
  /** the run's start / end, ISO */
  at: string | null;
  /** the owner has switched the job on */
  on: boolean;
  /** the job is made of a recipe (the site's own; its steps are fixed) */
  recipe: boolean;
}

export interface TasksMapped extends LegoTasks {
  extra: Record<string, CardExtra>;
}
