/**
 * THE ONE-TIME TASKS OF THE WORKER, AS THE OWNER READS THEM (D200, D202) — pure. The worker runs two things «once, ever» under a fixed slot: the stored days that added another currency (`v1`) and the 62-day rebuild — link, pull Meta, work the truth out, in that order (`v2`). Whether each ran, failed or is still going is a row of `JobRun`; this shapes those rows for `/api/health` (owner only), so nobody has to open the worker's log to know.
 */
export const ONE_TIME_JOBS = ["truth.currency", "history.rebuild", "tasks.countries"] as const;
/** the fixed slot each runs under: `history.rebuild` is «v2» (D202 — the three D198 tasks it replaces, `products.relink` · `meta.backfill` · `truth.last62`, stay in the history as «v1» rows) */
export const ONE_TIME_SLOT: Record<(typeof ONE_TIME_JOBS)[number], string> = { "truth.currency": "v1", "history.rebuild": "v2", "tasks.countries": "v1" };
export type OneTimeJob = (typeof ONE_TIME_JOBS)[number];

export interface OneTimeRow {
  job: OneTimeJob;
  status: "waiting" | "running" | "ok" | "failed";
  attempt: number;
  startedAt: string | null;
  finishedAt: string | null;
  /** the failure, short */
  error: string | null;
  /** the numbers of the run (a few keys, never a list of names) */
  stats: Record<string, unknown> | null;
}

interface Row {
  job: string;
  slot: string;
  status: string;
  attempt: number;
  startedAt: Date;
  finishedAt: Date | null;
  error: string | null;
  stats: unknown;
}

/** the scalar facts of a run's stats and the one-level ones that say how a part went (`truth`, `relinkTruth`); lists of names and accounts become a count */
export function briefStats(stats: unknown): Record<string, unknown> | null {
  if (!stats || typeof stats !== "object" || Array.isArray(stats)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(stats as Record<string, unknown>)) {
    if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v;
    else if (typeof v === "string") out[k] = v.slice(0, k === "error" ? 400 : 160);
    // D202: the per-account spend of the rebuild (ad rows · Meta's own total · the residual) stays a list: it is the answer to «هل الموقع بيساوي ميتا»
    else if (Array.isArray(v) && (k === "spend" || k === "failed")) out[k] = v.slice(0, 30).map((x) => briefStats(x));
    else if (Array.isArray(v)) out[`${k}Count`] = v.length;
    else if (typeof v === "object") out[k] = briefStats(v);
  }
  return out;
}

/** One row per one-time task, in the order the worker runs them: a task with no row has not started yet («waiting»). */
export function oneTimeRows(rows: readonly Row[]): OneTimeRow[] {
  return ONE_TIME_JOBS.map((job) => {
    const r = rows.find((x) => x.job === job && x.slot === ONE_TIME_SLOT[job]);
    if (!r) return { job, status: "waiting" as const, attempt: 0, startedAt: null, finishedAt: null, error: null, stats: null };
    const status = r.status === "ok" || r.status === "failed" || r.status === "running" ? r.status : "failed";
    return { job, status, attempt: r.attempt, startedAt: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, error: r.error ? r.error.slice(0, 300) : null, stats: briefStats(r.stats) };
  });
}

/** What the last Meta pull could not link: the count and the first campaigns with what their name says and the codes that might be it (null before any pull says so). */
export function productLinksOf(stats: unknown): { unlinkedCount: number; unlinked: unknown[]; viaFamily: number } | null {
  if (!stats || typeof stats !== "object") return null;
  const s = stats as { unlinked?: unknown; unlinkedCount?: unknown; viaFamily?: unknown };
  const list = Array.isArray(s.unlinked) ? s.unlinked : [];
  return { unlinkedCount: typeof s.unlinkedCount === "number" ? s.unlinkedCount : list.length, unlinked: list.slice(0, 30), viaFamily: typeof s.viaFamily === "number" ? s.viaFamily : 0 };
}
