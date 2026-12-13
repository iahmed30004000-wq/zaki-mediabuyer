import { missedWeek, type MissedWeek } from "@/core/missed-week";
import { db } from "./db";

const WEEK_MS = 7 * 24 * 3_600_000;

/** One read for the counter of the tasks screen: the slots of the last 7 days that have a moment (a manual run has none), as thin rows. */
export async function loadMissedWeek(now = new Date()): Promise<MissedWeek> {
  const rows = await db.workflowRun.findMany({
    where: { scheduledFor: { gte: new Date(now.getTime() - WEEK_MS), lte: now }, status: { in: ["missed", "ok", "failed", "running", "waiting", "lost"] } },
    select: { workflowId: true, status: true, scheduledFor: true },
    take: 5000,
  });
  return missedWeek(rows.map((r) => ({ jobKey: r.workflowId, status: r.status, scheduledFor: r.scheduledFor })));
}
