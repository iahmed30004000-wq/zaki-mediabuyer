/**
 * HOW LONG A REQUEST FOR THE OWNER'S DECISION LIVES (v7 · 1-B, D242) — pure.
 * A request that a scheduled slot opened has an end the TASK chooses (the owner edits it on the task page):
 *   day        it ends with its day — the site's own calendar day (`ammanKey`): the request of a slot ends when the day of that slot ends
 *   next_slot  it ends when the next slot of the task opens
 *   never      no end (what a request that no slot opened has, always)
 *   empty      the default: a task that runs every day or more often ends its request with its day; a rarer one has no end, until the owner says
 * What the end means: the request closes as «انتهى يومها بلا قرار» («انتهى وقتها بلا قرار» for a task that does not run every day), the run it held ends as skipped for that reason
 * (never «فاتت», «فشلت» or «انقطعت»), nothing is published or sent. A newer request for the same task and step closes the older one as «انتخطّت: إجا طلب أجدد».
 */
import { ammanKey, addDays, keyMs } from "./dates";
import { nextRuns, isValidCron } from "./cron";

export const APPROVAL_ENDS = ["day", "next_slot", "never"] as const;
export type ApprovalEnds = (typeof APPROVAL_ENDS)[number];
export const isApprovalEnds = (v: unknown): v is ApprovalEnds => typeof v === "string" && (APPROVAL_ENDS as readonly string[]).includes(v);

/** The statuses of a request that ended without the owner's word: outside the two the decision door accepts (pending, postponed). */
export const ENDED_STATUSES = ["ended_day", "ended_time", "superseded"] as const;
export type EndedStatus = (typeof ENDED_STATUSES)[number];
export const isEndedStatus = (s: unknown): s is EndedStatus => typeof s === "string" && (ENDED_STATUSES as readonly string[]).includes(s);

/** The words of an ended request — on the card, in the inbox, in the morning line. */
export const ENDED_WORD: Record<EndedStatus, string> = {
  ended_day: "انتهى يومها بلا قرار",
  ended_time: "انتهى وقتها بلا قرار",
  superseded: "انتخطّت: إجا طلب أجدد",
};

/** Why the run that held an ended request ended as skipped (`endReason`). */
export const END_REASON: Record<EndedStatus, string> = { ended_day: "no_decision_day", ended_time: "no_decision_time", superseded: "superseded" };
export const END_REASONS: readonly string[] = Object.values(END_REASON);

/** The options of the task page, in the owner's words. */
export const APPROVAL_ENDS_AR: Record<ApprovalEnds | "default", string> = {
  default: "حسب المهمة (يومها إذا بتشتغل كل يوم)",
  day: "بينتهي مع يومها",
  next_slot: "بينتهي لما يجي موعدها الجاي",
  never: "ما بينتهي",
};

const DAY_MS = 86_400_000;

/** The instant the Amman calendar day after the one of `at` begins — the end of the day of `at`. */
export function dayEndOf(at: Date): Date {
  const next = addDays(ammanKey(at), 1);
  // Amman's offset is a whole number of hours: start from the UTC midnight of that date and walk to the real midnight
  let t = keyMs(next) - 3 * 3_600_000;
  while (ammanKey(new Date(t - 1)) === next) t -= 3_600_000;
  while (ammanKey(new Date(t)) !== next) t += 3_600_000;
  return new Date(t);
}

/** Does the task run every day or more often (some two slots within a day of each other)? A task with no schedule, or an unreadable one, does not. */
export function runsDailyOrMore(schedule: string | null | undefined, from: Date): boolean {
  if (!schedule || !isValidCron(schedule)) return false;
  const runs = nextRuns(schedule, from, 6);
  if (runs.length < 2) return false;
  for (let i = 1; i < runs.length; i++) if (runs[i]!.getTime() - runs[i - 1]!.getTime() <= DAY_MS) return true;
  return false;
}

export interface EndTask {
  schedule: string | null;
  /** the owner's choice on the task page; null = the default */
  approvalEnds: string | null;
}

/**
 * When the request a slot opened ends, and how it reads when it does. Null = it has no end. `slot` is the moment of the slot (the run's `scheduledFor`).
 * Pure: the same task and slot always give the same end.
 */
export function endOfRequest(task: EndTask, slot: Date): { at: Date; status: "ended_day" | "ended_time" } | null {
  const daily = runsDailyOrMore(task.schedule, new Date(slot.getTime() - 1));
  const way: ApprovalEnds | null = isApprovalEnds(task.approvalEnds) ? task.approvalEnds : daily ? "day" : null;
  if (way === null || way === "never") return null;
  if (way === "day") return { at: dayEndOf(slot), status: daily ? "ended_day" : "ended_time" };
  const next = task.schedule && isValidCron(task.schedule) ? nextRuns(task.schedule, slot, 1, 60)[0] : undefined;
  if (!next) return null;
  return { at: next, status: "ended_time" };
}
