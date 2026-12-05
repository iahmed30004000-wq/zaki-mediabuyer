import type { Prisma } from "@prisma/client";
import { queueAssignee } from "@/core/handoff";
import type { WfGraph } from "@/core/workflow";
import type { NodeStates } from "@/core/workflow-pure";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { noProofIds, proofAskTitle } from "./log-rule";

/** the kind of the one request a run keeps open while a step still owes its proof */
export const PROOF_KIND = "needs_proof";

/**
 * D216 · ONE request per run, for the proof a step owes: opened when a run ends `ok` with a step reported done and nothing to show, kept up to date by every later call, and closed the moment nothing is owed.
 * It never touches the run (the record stays as it was written) and it has no end time: it waits «لحد ما يوصل». Written by the site beside the record, never instead of it.
 * `doer` is who is asked (the agent that logged the run, else the job's own).
 */
export async function syncProofRequest(run: { status: string; ref: string; nodeStates: unknown }, wf: { key: string; name: string; assigneeKey: string | null }, graph: Pick<WfGraph, "nodes">, doer: string | null, actor: Actor, now = new Date()): Promise<{ owed: string[]; opened: boolean; closed: boolean }> {
  if (run.status !== "ok") return { owed: [], opened: false, closed: false };
  const owed = noProofIds(graph, run.nodeStates as NodeStates);
  const open = await db.handoff.findFirst({ where: { workflowKey: wf.key, runRef: run.ref, kind: PROOF_KIND, status: { in: ["open", "claimed"] } } });
  if (!owed.length) {
    if (!open) return { owed, opened: false, closed: false };
    const r = await db.handoff.updateMany({ where: { id: open.id, status: { in: ["open", "claimed"] } }, data: { status: "done", doneBy: "auto", doneAt: now, resultNote: "وصل الدليل" } });
    return { owed, opened: false, closed: r.count > 0 };
  }
  const title = proofAskTitle(owed);
  const steps = owed.map((id) => ({ id, label: graph.nodes.find((n) => n.id === id)?.label ?? id }));
  const context = {
    job: wf.key,
    need: `${wf.name}: ${title}`.slice(0, 500),
    steps,
    how: `ابعت log_run (job=${wf.key}, ref=${run.ref}) لنفس الخطوات: node done مع proof (رابط أو رقم أو عدد). بيسكّر لحاله لما يوصل الدليل.`,
  } as unknown as Prisma.InputJsonValue;
  if (open) {
    // the same request, with the steps that are still owed
    if (open.title !== title) await db.handoff.update({ where: { id: open.id }, data: { title, context } });
    return { owed, opened: false, closed: false };
  }
  const row = await db.handoff.create({ data: { workflowKey: wf.key, runRef: run.ref, kind: PROOF_KIND, title, context, assignee: doer ?? queueAssignee(wf.assigneeKey), createdBy: "site", createdAt: now } });
  await audit(actor, "handoff.create", { type: "handoff", id: row.id }, { after: { workflow: wf.key, kind: PROOF_KIND, assignee: row.assignee, steps: owed } });
  return { owed, opened: true, closed: false };
}
