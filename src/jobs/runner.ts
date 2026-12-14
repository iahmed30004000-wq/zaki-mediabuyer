/**
 * The job runner (DECISIONS D3: database rows instead of BullMQ). A run is a JobRun row unique on (job, slot): the
 * insert IS the lock, so the same job never runs twice for the same slot — two workers, a restart, a double click.
 *
 * A slot is not burned by a failure any more (v6 P0-1, N-07): a job given `retries` is tried again by the next round of the
 * worker until it has had `retries + 1` attempts; a row left «running» by a process that died is closed as «interrupted»
 * after 30 minutes. The claim of a retry is a compare-and-set on the row, so two workers never both retry.
 */
import { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { STALE_RUNNING_MS, slotAction } from "@/core/job-slot";
import { OFF_NOTE, parseJobsOff } from "@/core/worker-jobs";

export type JobResult = Record<string, unknown> | void;

/** A job that fails but has something worth keeping about how far it got (D204): the run row keeps `stats` next to the error. */
export class JobFailure extends Error {
  constructor(message: string, public stats: Record<string, unknown>) {
    super(message);
  }
}

let draining = false;
/** After SIGTERM no new job starts; the one running finishes (or the process is cut, and its row is closed later as interrupted). */
export function stopStarting() {
  draining = true;
}
export function isStopping() {
  return draining;
}

/** The jobs the owner switched off (src/core/worker-jobs.ts): the worker refreshes this at the start of every round; empty = nothing changes. */
let off: ReadonlySet<string> = new Set();
export function setJobsOff(keys: readonly string[]) {
  off = new Set(keys);
}
/** One read of the owner's setting per round. A read that fails keeps what the last round knew: a hiccup never turns a switched-off job back on (only the first round after a restart starts from «nothing off»). */
export async function refreshJobsOff(read: () => Promise<unknown>) {
  try {
    setJobsOff(parseJobsOff(await read()));
  } catch {
    /* keep the last set */
  }
}

/** Runs `fn` once for `slot` (e.g. "2026-10-26T09"); returns null when that slot already ran or is running (or the process is shutting down). */
export async function runOnce(job: string, slot: string, fn: () => Promise<JobResult>, opts: { retries?: number } = {}): Promise<{ ok: boolean; stats?: JobResult; error?: string } | null> {
  if (draining) return null;
  // the owner's switch: the run is still written for its slot, with «مطفية من المالك» and nothing else done (and never tried again)
  const switchedOff = off.has(job);
  const run: () => Promise<JobResult> = switchedOff ? async () => ({ skipped: OFF_NOTE }) : fn;
  const retries = switchedOff ? 0 : (opts.retries ?? 0);
  let runId: string;
  try {
    runId = (await db.jobRun.create({ data: { job, slot, status: "running" } })).id;
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    const claimed = await claimRetry(job, slot, retries);
    if (!claimed) {
      // a slot this job had already failed (and would have been tried again) is closed by the switch, so what waits on it (the work log waits on the registration) is not left waiting
      if (switchedOff) await db.jobRun.updateMany({ where: { job, slot, status: "failed" }, data: { status: "ok", finishedAt: new Date(), error: null, stats: { skipped: OFF_NOTE } } });
      return null;
    }
    runId = claimed;
  }
  try {
    const stats = await run();
    await db.jobRun.update({ where: { id: runId }, data: { status: "ok", finishedAt: new Date(), error: null, stats: (stats ?? {}) as Prisma.InputJsonValue } });
    return { ok: true, stats };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    const kept = e instanceof JobFailure ? { stats: e.stats as Prisma.InputJsonValue } : {};
    await db.jobRun.update({ where: { id: runId }, data: { status: "failed", finishedAt: new Date(), error: error.slice(0, 2000), ...kept } });
    return { ok: false, error };
  }
}

/** The slot has a row: take it over for another attempt when the rules allow, else null. */
async function claimRetry(job: string, slot: string, retries: number): Promise<string | null> {
  const row = await db.jobRun.findUnique({ where: { job_slot: { job, slot } } });
  if (!row) return null;
  const now = new Date();
  const act = slotAction(row, now, retries);
  if (act.interrupt) await db.jobRun.updateMany({ where: { id: row.id, status: "running", attempt: row.attempt }, data: { status: "failed", finishedAt: now, error: "interrupted" } });
  if (!act.retry) return null;
  const won = await db.jobRun.updateMany({
    where: { id: row.id, status: "failed", attempt: row.attempt },
    // D204: the error of the attempt that failed STAYS while the next one runs (it was wiped here, so `/api/health` showed «running» with no word about why the last two attempts failed); a run that ends ok clears it
    data: { status: "running", attempt: row.attempt + 1, startedAt: now, finishedAt: null },
  });
  return won.count === 1 ? row.id : null;
}

/** Rows left «running» by a process that died (a deploy restarts the worker at any hour) are closed as failed «interrupted» after 30 minutes. */
export async function sweepInterrupted(now = new Date()): Promise<number> {
  const r = await db.jobRun.updateMany({ where: { status: "running", startedAt: { lt: new Date(now.getTime() - STALE_RUNNING_MS) } }, data: { status: "failed", finishedAt: now, error: "interrupted" } });
  return r.count;
}

/** When the last successful run of a job finished (the «stale data» rule reads this, spec 6.4 rule.stale_data). */
export async function lastSuccess(job: string): Promise<Date | null> {
  // R-06: a run that SKIPPED (waiting out a backoff, not linked) is saved as «ok» but pulled nothing: it is not a success, and the data it left is not fresh
  const rows = await db.jobRun.findMany({ where: { job, status: "ok" }, orderBy: { finishedAt: "desc" }, take: 50 });
  const real = rows.find((r) => !(r.stats && typeof r.stats === "object" && !Array.isArray(r.stats) && "skipped" in (r.stats as Record<string, unknown>)));
  return real?.finishedAt ?? null;
}
