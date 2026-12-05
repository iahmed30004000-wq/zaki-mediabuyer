import { countProof, type ProofCount } from "@/core/proof-count";
import { db } from "./db";

/** D212: the steps done green (with a proof or a note) against grey (done with nothing to show) in the last 24 hours, per task — read only. */
export async function loadProofCount(now = new Date(), windowHours = 24): Promise<ProofCount> {
  const since = new Date(now.getTime() - windowHours * 3_600_000);
  const runs = await db.workflowRun.findMany({ where: { OR: [{ startedAt: { gte: since } }, { updatedAt: { gte: since } }] }, select: { nodeStates: true, status: true, workflow: { select: { key: true } } }, take: 2000 });
  return countProof(runs.map((r) => ({ task: r.workflow.key, nodeStates: r.nodeStates, status: r.status })), windowHours);
}
