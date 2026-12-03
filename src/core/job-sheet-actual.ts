/**
 * THE «الفعلي» OF THE TASK SHEET (T10 · D169) — pure. How long a task really took: the average of its last seven runs that went well, from the run log (start to end of the run). A step has its own
 * actual only when the runs carry real step times: a step that the agent reported with its own start and end (never one the site guessed from the run's status — `inferred`) in at least two of those runs.
 * Anything less is «—», never zero and never a guess; the sheet then shows the task as a whole only.
 */
export const ACTUAL_RUNS = 7;
/** A step needs this many real timings among the last runs before its actual is shown. */
export const MIN_STEP_SAMPLES = 2;

export interface RunSample {
  status: string;
  startedAt: Date | string;
  finishedAt: Date | string | null;
  nodeStates?: unknown;
}

export interface Actual {
  /** minutes, one decimal */
  min: number;
  /** how many runs it is the average of */
  n: number;
}

export interface SheetActual {
  job: Actual | null;
  steps: Record<string, Actual>;
}

const ms = (d: Date | string | null | undefined): number => (d ? new Date(d).getTime() : NaN);
const round1 = (n: number): number => Math.round(n * 10) / 10;
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

/** The newest runs that ended well (status `ok`), at most `ACTUAL_RUNS`. `runs` can come in any order. */
export const lastGoodRuns = <T extends RunSample>(runs: readonly T[]): T[] => runs.filter((r) => r.status === "ok").sort((a, b) => ms(b.startedAt) - ms(a.startedAt)).slice(0, ACTUAL_RUNS);

export function actualMinutes(runs: readonly RunSample[]): SheetActual {
  const good = lastGoodRuns(runs);
  const whole = good.map((r) => (ms(r.finishedAt) - ms(r.startedAt)) / 60_000).filter((m) => Number.isFinite(m) && m >= 0);
  const job: Actual | null = whole.length ? { min: round1(mean(whole)), n: whole.length } : null;
  const per = new Map<string, number[]>();
  for (const r of good) {
    const states = r.nodeStates && typeof r.nodeStates === "object" ? (r.nodeStates as Record<string, { status?: string; startedAt?: string; endedAt?: string; inferred?: boolean }>) : {};
    for (const [id, s] of Object.entries(states)) {
      if (!s || s.status !== "done" || s.inferred) continue;
      const m = (ms(s.endedAt) - ms(s.startedAt)) / 60_000;
      if (Number.isFinite(m) && m >= 0) per.set(id, [...(per.get(id) ?? []), m]);
    }
  }
  const steps: Record<string, Actual> = {};
  for (const [id, xs] of per) if (xs.length >= MIN_STEP_SAMPLES) steps[id] = { min: round1(mean(xs)), n: xs.length };
  return { job, steps };
}
