/**
 * THE WINDOW OF A TASK, BY ITS DOER, AND ITS MEASURED LENGTH (v7 · step 2, D244) — pure. Clock fix, part two.
 *
 *  · the START window of a task (how long after its time the site waits before it writes «فاتت», and how long a run may stay silent before it is «انقطعت») comes from the KIND of its doer —
 *    the site's own code, or an agent — and those two starting pairs are SETTINGS (`tasks.window_start`), not constants. The owner can type his own on the task page (the columns `graceMin`
 *    and `silenceMin`). The starting pairs are today's until he types: 15 and 90.
 *  · the MEASURED length is the mean of the last good runs (src/core/job-sheet-actual.ts), stored on the task when a run ends well. The task's expected length is corrected from it, and a value
 *    typed by hand still wins. The silence limit follows the task's length (a factor of it, between a floor and a ceiling — `tasks.silence_rule`), and a limit typed by hand wins too.
 *  · nothing here reads a database or a clock; a missing number stays `null` (never zero, never a guess).
 */

/** The two kinds of doer a starting window is set for. The laptop's own window (all day) is step 4, where «needs the laptop» becomes data. */
export const DOER_KINDS = ["site", "agent"] as const;
export type DoerKind = (typeof DOER_KINDS)[number];

export interface WindowStart {
  /** minutes after its time before a slot with no run is «فاتت» */
  graceMin: number;
  /** minutes of silence before a started run is «انقطعت» */
  silenceMin: number;
}
export type WindowStarts = Record<DoerKind, WindowStart>;

/** Today's numbers (the column defaults): the site changes nothing on deploy until the owner types his own. */
export const DEFAULT_WINDOW_STARTS: WindowStarts = { site: { graceMin: 15, silenceMin: 90 }, agent: { graceMin: 15, silenceMin: 90 } };

/** The bounds of every window number, in minutes. The clock looks 6 hours back (src/core/watch-plan.ts), so a grace beyond it would never be reached. */
export const GRACE_MIN_RANGE = { min: 1, max: 360 } as const;
export const SILENCE_MIN_RANGE = { min: 5, max: 1440 } as const;

/** How the silence limit follows the length: factor × length, never below the floor or above the ceiling. Settings (`tasks.silence_rule`); these are the starting numbers. */
export interface SilenceRule {
  factor: number;
  floorMin: number;
  ceilMin: number;
}
export const DEFAULT_SILENCE_RULE: SilenceRule = { factor: 3, floorMin: 30, ceilMin: 360 };

/** How many good runs a measured length needs before it corrects anything (one lucky run is not a length). */
export const MEASURED_MIN_RUNS = 3;

const whole = (n: unknown, r: { min: number; max: number }, fallback: number): number => {
  const x = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : NaN;
  return Number.isNaN(x) ? fallback : Math.min(r.max, Math.max(r.min, x));
};

/** What the setting says, made safe: a missing or broken value falls back to today's number, a number outside its range is pulled into it. */
export function windowStartsOf(raw: unknown): WindowStarts {
  const o = raw && typeof raw === "object" ? (raw as Partial<Record<DoerKind, Partial<WindowStart>>>) : {};
  const one = (k: DoerKind): WindowStart => ({
    graceMin: whole(o[k]?.graceMin, GRACE_MIN_RANGE, DEFAULT_WINDOW_STARTS[k].graceMin),
    silenceMin: whole(o[k]?.silenceMin, SILENCE_MIN_RANGE, DEFAULT_WINDOW_STARTS[k].silenceMin),
  });
  return { site: one("site"), agent: one("agent") };
}

export function silenceRuleOf(raw: unknown): SilenceRule {
  const o = raw && typeof raw === "object" ? (raw as Partial<SilenceRule>) : {};
  const factor = typeof o.factor === "number" && Number.isFinite(o.factor) ? Math.min(20, Math.max(1, o.factor)) : DEFAULT_SILENCE_RULE.factor;
  const floorMin = whole(o.floorMin, SILENCE_MIN_RANGE, DEFAULT_SILENCE_RULE.floorMin);
  const ceilMin = Math.max(floorMin, whole(o.ceilMin, SILENCE_MIN_RANGE, DEFAULT_SILENCE_RULE.ceilMin));
  return { factor, floorMin, ceilMin };
}

/** Who carries a task out, for its window: the site's own code (a recipe, or the site wakes and runs it) or an agent. */
export function doerKindOf(j: { recipe?: string | null; wake?: string | null; assigneeKey?: string | null }): DoerKind {
  return j.recipe || j.wake === "site_run" || j.assigneeKey === "site" ? "site" : "agent";
}

/** The window a new task starts with. */
export const startingWindow = (kind: DoerKind, starts: WindowStarts): WindowStart => starts[kind];

export interface Expected {
  min: number;
  /** typed: the owner's own number · measured: from the run log */
  source: "typed" | "measured";
  /** how many good runs the measured number is the mean of */
  runs?: number;
}

/** The task's expected length: the number typed by hand wins; else the measured one once it has enough runs; else nothing («—»). */
export function expectedOf(j: { expectedMin?: number | null; measuredMin?: number | null; measuredRuns?: number | null }): Expected | null {
  if (j.expectedMin && j.expectedMin > 0) return { min: j.expectedMin, source: "typed" };
  if (j.measuredMin && j.measuredMin > 0 && (j.measuredRuns ?? 0) >= MEASURED_MIN_RUNS) return { min: j.measuredMin, source: "measured", runs: j.measuredRuns ?? undefined };
  return null;
}

export interface Silence {
  min: number;
  /** typed: his number · length: factor × the task's length · start: the doer's starting number (nothing is known about the length yet) */
  source: "typed" | "length" | "start";
}

/**
 * The silence limit of a task: a number typed by hand wins; else it follows the MEASURED length of the task (factor × it, between a floor and a ceiling); else it is the starting number (the `maxRunMin`
 * column — 90 until somebody changes it). A task with no measured length therefore judges exactly as it did before, also when somebody typed an expected length for it: a typed expected length is a
 * statement for the sheet, not a promise of how long a run may stay silent.
 */
export function silenceOf(j: { silenceMin?: number | null; maxRunMin: number; measuredMin?: number | null; measuredRuns?: number | null }, rule: SilenceRule = DEFAULT_SILENCE_RULE): Silence {
  if (j.silenceMin && j.silenceMin > 0) return { min: j.silenceMin, source: "typed" };
  const len = j.measuredMin && j.measuredMin > 0 && (j.measuredRuns ?? 0) >= MEASURED_MIN_RUNS ? j.measuredMin : null;
  if (len) return { min: Math.min(rule.ceilMin, Math.max(rule.floorMin, Math.round(len * rule.factor))), source: "length" };
  return { min: j.maxRunMin, source: "start" };
}

/** Does this save change the window to a number the task already has? (so a press that changes nothing writes nothing) */
export const sameWindow = (a: { graceMin: number; silenceMin: number | null }, b: { graceMin: number; silenceMin: number | null }): boolean => a.graceMin === b.graceMin && (a.silenceMin ?? null) === (b.silenceMin ?? null);
