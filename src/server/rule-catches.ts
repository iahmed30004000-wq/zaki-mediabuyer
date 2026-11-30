/**
 * LANE W4-rules-motion — THE RULE CATCHES, the server side: what the run log says sentence rules really stopped in the last 30 minutes, and how many each caught today (Amman).
 * Two reads: the audit rows `run.rule_breach` of today, then the live lines of the pieces of the runs those rows point at (for the plain message). Nothing is written.
 */
import { ammanKey, ammanInstant } from "@/core/dates";
import { BREACH_ACTION, CATCH_WINDOW_MS, MAX_CATCHES, countByRule, deriveRuleCatches, type BreachRow, type RuleCatchesLive } from "@/core/rule-catches";
import { db } from "./db";

/** Midnight of the business day (Asia/Amman) that `now` is in. */
export const startOfAmmanDay = (now: Date): Date => ammanInstant(ammanKey(now), "00:00") ?? new Date(now.getTime() - 24 * 3_600_000);

export async function loadRuleCatches(now: Date = new Date()): Promise<RuleCatchesLive> {
  const midnight = startOfAmmanDay(now);
  const since = new Date(Math.min(midnight.getTime(), now.getTime() - CATCH_WINDOW_MS));
  const rows = await db.auditLog.findMany({ where: { action: BREACH_ACTION, createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: 1000, select: { id: true, action: true, targetId: true, after: true, createdAt: true } });
  const recent = rows.filter((r) => r.createdAt.getTime() >= now.getTime() - CATCH_WINDOW_MS);
  const jobs = [...new Set(recent.slice(0, MAX_CATCHES * 2).map((r) => r.targetId).filter((k): k is string => !!k))];
  const runs = jobs.length ? await db.workflowRun.findMany({ where: { workflow: { key: { in: jobs } }, updatedAt: { gte: new Date(now.getTime() - CATCH_WINDOW_MS - 120_000) } }, select: { nodeStates: true, workflow: { select: { key: true } } }, orderBy: { updatedAt: "desc" }, take: 200 }) : [];
  return {
    ok: true,
    now: now.toISOString(),
    catches: deriveRuleCatches(rows, runs.map((r) => ({ job: r.workflow.key, nodeStates: r.nodeStates })), now.getTime()),
    today: countByRule(rows, midnight.getTime(), now.getTime()),
  };
}
