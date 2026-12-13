/**
 * THE HUB, step H1 (D261) — the server half: is the owner's switch on, and which approvals are an agent's own. The rule itself is pure (src/core/hub-agents.ts).
 * Off (the default) = no tool changes its answer.
 */
import { approvalIsMine, hubAgentsOf } from "@/core/hub-agents";
import { db } from "./db";
import { getSetting } from "./settings";

export async function hubAgentsOn(): Promise<boolean> {
  return hubAgentsOf(await getSetting("hub.agents")).on;
}

/** Keeps the approvals that belong to this agent's token (one trip for the assignees of the tasks they hang on). */
export async function ownApprovals<T extends { workflowKey: string | null; requestedBy?: string | null }>(actorKey: string | null | undefined, rows: T[]): Promise<T[]> {
  const keys = [...new Set(rows.flatMap((r) => (r.workflowKey ? [r.workflowKey] : [])))];
  const flows = keys.length ? await db.workflow.findMany({ where: { key: { in: keys } }, select: { key: true, assigneeKey: true } }) : [];
  const assignee = new Map(flows.map((f) => [f.key, f.assigneeKey]));
  return rows.filter((r) => approvalIsMine(actorKey, { requestedBy: r.requestedBy ?? null, workflowAssignee: r.workflowKey ? (assignee.get(r.workflowKey) ?? null) : null }));
}
