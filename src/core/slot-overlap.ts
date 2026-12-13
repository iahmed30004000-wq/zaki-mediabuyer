/**
 * A SLOT ON TOP OF ANOTHER (v7 · step 4-B, D248) — pure. Two tasks of the SAME doer whose slots fall on each other: the second one starts while the first is still being done, so it waits its turn («بالدور»).
 * That is allowed — nothing is refused — but the owner is told BEFORE the save, with the names, and presses «احفظ رغم هيك» (the save door asks for it with `overlapOk`).
 *
 * Two slots are on top of each other when one starts inside the other's length: the typed or measured length of the task, else none (only the very same minute). The next days are looked at (not all of time): a task
 * that runs every few minutes is looked at for its first 600 slots (about a day at a five-minute step) — the warning is for a time the owner picks, and this keeps it cheap (a binary search per slot).
 */
import { nextRuns } from "./cron";
import { weekdayOf } from "./dates";

export interface SlotTask {
  key: string;
  name: string;
  schedule: string | null;
  /** a one-time task's moment (ISO) */
  runsAt?: string | null;
  /** the task's own days (runDays), null = every day */
  days?: number[] | null;
  /** its length in minutes (typed or measured), null = unknown */
  lengthMin?: number | null;
}

/** how far ahead the slots are looked at */
export const OVERLAP_DAYS = 3;
const MAX_SLOTS = 600;
const MIN = 60_000;

/** The moments the task starts in the next days (sorted). */
export function slotsAhead(t: Pick<SlotTask, "schedule" | "runsAt" | "days">, now: Date): number[] {
  if (t.runsAt) {
    const at = Date.parse(t.runsAt);
    return Number.isFinite(at) && at > now.getTime() && at - now.getTime() <= OVERLAP_DAYS * 86_400_000 ? [at] : [];
  }
  if (!t.schedule) return [];
  try {
    return nextRuns(t.schedule, now, MAX_SLOTS, OVERLAP_DAYS)
      .filter((d) => !t.days || t.days.includes(weekdayOf(d)))
      .map((d) => d.getTime());
  } catch {
    return [];
  }
}

/** The tasks of `others` that start inside this task's length, or have it start inside theirs (in the next days). Order: by name, then key. */
export function overlapsOf(mine: SlotTask, others: readonly SlotTask[], now: Date): SlotTask[] {
  const a = slotsAhead(mine, now);
  if (!a.length) return [];
  const lenA = Math.max(0, mine.lengthMin ?? 0) * MIN;
  // the first of `a` that is after `x` (a is sorted)
  const firstAfter = (x: number): number => {
    let lo = 0;
    let hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid]! > x) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  };
  const hits = others.filter((o) => {
    if (o.key === mine.key) return false;
    const lenB = Math.max(0, o.lengthMin ?? 0) * MIN;
    // one of mine lands on b (same moment), inside b's length, or b lands inside mine: a ∈ (b − lenA, b + lenB), or a = b
    return slotsAhead(o, now).some((b) => {
      const i = firstAfter(lenA > 0 ? b - lenA : b - 1);
      return i < a.length && a[i]! < b + lenB + (lenB === 0 ? 1 : 0);
    });
  });
  return hits.sort((p, q) => p.name.localeCompare(q.name) || p.key.localeCompare(q.key));
}

/** The sentence the owner reads before the save: a task that bends waits its turn; one that must start on time does not (it goes to its fallback, else it is missed). */
export function overlapMessage(hits: readonly SlotTask[], opts: { flexible?: boolean } = {}): string {
  const names = hits.slice(0, 3).map((h) => `«${h.name}»`).join(" و");
  const more = hits.length > 3 ? ` و${hits.length - 3} غيرها` : "";
  const what = opts.flexible === false ? "هالمهمة لازم تبلّش عالوقت، فإذا المنفّذ كان مشغول بتروح للبديل أو بتفوت" : "اللي بيجي تاني بيستنى دوره («بالدور») وما بيتأخّر";
  return `هالموعد بيوقع فوق موعد ${names}${more} لنفس المنفّذ: ${what}. احفظ رغم هيك؟`;
}
