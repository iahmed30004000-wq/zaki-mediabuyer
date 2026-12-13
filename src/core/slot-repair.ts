/**
 * ONE RECORD PER SLOT (v7 · step 1-A) — pure. A slot the site wrote «فاتت» for is not final: a run that arrives for it later, however it names the slot, repairs
 * THE SAME ROW (it reads «تمّت · متأخرة»), so the slot has one record and one verdict. Three ways a late run meets its slot (docs/design/BUILD-ORDER.md, step 1-A):
 *   1. it is logged under the slot's own reference            → the row is found by its reference (already so; not this file's business)
 *   2. it is logged under a reference of its own WITH a `scheduled_for` → the row of that slot
 *   3. it is logged under a reference of its own with NO `scheduled_for`, after the grace → the latest missed slot nothing else answered
 * A manual run answers no slot, so it never repairs one.
 */
import { slotFor, nearestSlot, type SlotJob } from "./slot-for";

/** A «missed» row can be repaired this long after its slot: a doer that comes back the next day still closes the slot it owed. */
export const REPAIR_WINDOW_H = 48;

export interface MissedRow {
  id: string;
  /** the slot the row stands for */
  scheduledFor: Date;
}

export interface LateRun {
  trigger: string;
  /** the slot the doer named (`scheduled_for`), if it did */
  scheduledFor?: Date | null;
  startedAt: Date;
}

/** The slot a late run answers, or null (a manual run, or no slot it can be tied to). */
export function slotOfLateRun(job: SlotJob, run: LateRun): Date | null {
  // only a scheduled run answers a slot: a manual one or one an event started does not
  if (run.trigger !== "schedule") return null;
  if (run.scheduledFor) return nearestSlot(job, run.scheduledFor, job.graceMin);
  return slotFor(job, run.startedAt);
}

/**
 * The «missed» row this run repairs, or null (it is a run of its own). `missed` = the job's `missed` rows with a slot, inside the repair window (the loader reads them).
 * With no named slot, and a start that is past the grace of every slot (so `slotFor` finds none), the LATEST missed slot before the run's start is the one it owed.
 */
export function pickRepair(job: SlotJob, run: LateRun, missed: readonly MissedRow[]): MissedRow | null {
  if (run.trigger !== "schedule" || !missed.length) return null;
  const slot = slotOfLateRun(job, run);
  if (slot) return missed.find((m) => m.scheduledFor.getTime() === slot.getTime()) ?? null;
  // it names no slot and no slot is near its start: it is the answer the doer owed for the latest missed one
  if (run.scheduledFor) return null;
  const before = missed.filter((m) => m.scheduledFor.getTime() <= run.startedAt.getTime() && run.startedAt.getTime() - m.scheduledFor.getTime() <= REPAIR_WINDOW_H * 3_600_000);
  return before.sort((a, b) => b.scheduledFor.getTime() - a.scheduledFor.getTime())[0] ?? null;
}

/** «تمّت · متأخرة»: the run began after its slot's grace was over (the slot was already «فاتت» when it came). Derived, never stored: nothing to migrate. */
export function isLateRun(run: { scheduledFor?: Date | string | null; startedAt: Date | string }, graceMin: number): boolean {
  if (!run.scheduledFor) return false;
  const slot = new Date(run.scheduledFor).getTime();
  const start = new Date(run.startedAt).getTime();
  return !Number.isNaN(slot) && !Number.isNaN(start) && start - slot > graceMin * 60_000;
}

export const LATE_WORD = "تمّت · متأخرة";
