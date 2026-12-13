/**
 * A SLOT ON TOP OF ANOTHER (v7 · step 4-B, D248) — pure. Two tasks of the SAME doer whose slots fall on each other: the second one starts while the first is still being done, so it waits its turn («بالدور»).
 * That is allowed — nothing is refused — but the owner is told BEFORE the save, with the names, and presses «احفظ رغم هيك» (the save door asks for it with `overlapOk`).
 *
 * Two slots are on top of each other when one starts inside the other's length: the typed or measured length of the task, else none (only the very same minute). The next days are looked at (not all of time).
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
const MAX_SLOTS = 80;
const MIN = 60_000;

/** The moments the task starts in the next days. */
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
  const hits = others.filter((o) => {
    if (o.key === mine.key) return false;
    const lenB = Math.max(0, o.lengthMin ?? 0) * MIN;
    return slotsAhead(o, now).some((b) => a.some((x) => x === b || (x > b && x < b + lenB) || (b > x && b < x + lenA)));
  });
  return hits.sort((p, q) => p.name.localeCompare(q.name) || p.key.localeCompare(q.key));
}

/** The sentence the owner reads before the save. */
export function overlapMessage(hits: readonly SlotTask[]): string {
  const names = hits.slice(0, 3).map((h) => `«${h.name}»`).join(" و");
  const more = hits.length > 3 ? ` و${hits.length - 3} غيرها` : "";
  return `هالموعد بيوقع فوق موعد ${names}${more} لنفس المنفّذ: اللي بيجي تاني بيستنى دوره («بالدور») وما بيتأخّر. احفظ رغم هيك؟`;
}
