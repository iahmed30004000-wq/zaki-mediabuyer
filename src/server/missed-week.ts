import { NO_DECISION_REASONS, missedWeek, type MissedWeek } from "@/core/missed-week";
import { db } from "./db";
import { memo } from "./memo";

const WEEK_MS = 7 * 24 * 3_600_000;
/** More missed slots than this in a week and the counter says «—» instead of a wrong number. */
const CAP = 2000;
const MINUTE = 60_000;

/**
 * The counter of the tasks screen, in two thin reads: the «missed» rows of the last 7 days (a rare status, newest first, capped), then — only for those slots — the rows that answered them.
 * `now` is cut to the minute so the read repeats between refreshes and is kept for 30 seconds. Null = too many to count honestly.
 */
export async function loadMissedWeek(now = new Date()): Promise<MissedWeek | null> {
  const at = Math.floor(now.getTime() / MINUTE) * MINUTE;
  return memo(`missed-week:${at}`, 30_000, async () => {
    const from = new Date(at - WEEK_MS);
    const missed = await db.workflowRun.findMany({ where: { status: "missed", scheduledFor: { gte: from, lte: new Date(at) } }, select: { workflowId: true, status: true, scheduledFor: true }, orderBy: { scheduledFor: "desc" }, take: CAP + 1 });
    if (missed.length > CAP) return null;
    const slots = [...new Set(missed.map((m) => m.scheduledFor!.getTime()))].map((t) => new Date(t));
    const answers = slots.length ? await db.workflowRun.findMany({ where: { workflowId: { in: [...new Set(missed.map((m) => m.workflowId))] }, scheduledFor: { in: slots }, status: { in: ["ok", "failed", "running", "waiting", "lost"] } }, select: { workflowId: true, status: true, scheduledFor: true }, take: CAP * 2 }) : [];
    // v7 · 1-B: the slots that ended with no decision (their own line): a count of skipped runs with that reason — one thin read
    const endedNoDecision = await db.workflowRun.count({ where: { status: "skipped", endReason: { in: [...NO_DECISION_REASONS] }, scheduledFor: { gte: from, lte: new Date(at) } } });
    return missedWeek([...missed, ...answers].map((r) => ({ jobKey: r.workflowId, status: r.status, scheduledFor: r.scheduledFor })), endedNoDecision);
  });
}
