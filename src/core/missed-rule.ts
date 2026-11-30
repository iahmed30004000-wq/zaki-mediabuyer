/**
 * THE ONE RULE OF «فاتت» (LEGO S2c). A scheduled moment is «missed» when its grace passed with no run to answer it, inside the working day, and it is a moment the job was expected to run at: not one before the job was made or before its
 * schedule last changed (the same floor the watchdog uses, src/core/watch-plan.ts). A run the watchdog wrote as `missed` is the same fact written down. «هلق»/the home lanes (`buildNow`), the day board (`buildDayBoard`), the run table and
 * the tasks cards all read it from `dayLine` (src/core/timeline.ts), which is the only place that applies these two functions, so they never disagree about WHICH tasks missed.
 * Pure: no clock but the `now` it is given.
 */

/** A slot that passed less than the job's `graceMin` (15 by default) ago is not «فات» yet (the run may be about to start). */
export const MISSED_DEFAULT_GRACE_MIN = 15;

/** The grace of the slot is over and nothing answered it. */
export function isMissedSlot(slotMs: number, graceMin: number | undefined, nowMs: number): boolean {
  return slotMs + (graceMin ?? MISSED_DEFAULT_GRACE_MIN) * 60_000 < nowMs;
}

/** The job was expected to run at this slot: it is not older than the job (or than the last change of its schedule). `since` = ISO of the newer of the two, or nothing known. */
export function slotWasExpected(slotMs: number, since: string | null | undefined): boolean {
  if (!since) return true;
  const s = Date.parse(since);
  return Number.isNaN(s) || slotMs >= s;
}
