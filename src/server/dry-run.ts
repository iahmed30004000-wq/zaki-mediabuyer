/**
 * «جرّبها» (LEGO · L9): the dry run of a task's chain — for every piece who would do it, from where, which rules apply and what is missing. It reads the task, the team, the systems and the rules; it writes nothing, sends nothing, asks nobody.
 */
import { connectedFrom } from "@/core/connected";
import { dryRun, type DryStep } from "@/core/piece-run";
import { pieceContext } from "@/core/pieces";
import { stepOrder, GraphSchema } from "@/core/workflow";
import { db } from "./db";
import { loadJob } from "./job-map";
import { adapterMissing, adapterSupports } from "./piece-adapters";
import { listSentenceRules } from "./sentence-rules";
import { rulesForTask } from "@/core/sentence-rules";
import { loadDoerContext } from "./step-exec";

export interface DryResult {
  job: { key: string; name: string };
  steps: DryStep[];
  /** every piece has someone to do it and nothing is missing */
  ready: boolean;
}

export async function dryRunJob(key: string): Promise<DryResult | null> {
  const wf = await loadJob(key);
  if (!wf || wf.archivedAt) return null;
  const graph = GraphSchema.parse(wf.graph);
  const [{ doers }, systems, rules, actors] = await Promise.all([loadDoerContext(), db.systemRow.findMany({ select: { key: true, name: true, active: true, capabilities: true } }), listSentenceRules(), db.actor.findMany({ select: { key: true, name: true } })]);
  const nameOf: Record<string, string> = Object.fromEntries(actors.map((a) => [a.key, a.name]));
  const steps = dryRun(
    stepOrder(graph),
    { adapters: adapterSupports, missing: adapterMissing, doers, jobAssignee: wf.assigneeKey },
    {
      names: nameOf,
      systems: systems.map((s) => ({ key: s.key, name: s.name, active: s.active })),
      rules: rulesForTask(rules.map((r) => ({ id: r.id, key: r.key, kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: r.enabled })), { key: wf.key, countries: wf.countries }),
      workflowKey: wf.key,
      connected: connectedFrom(process.env),
      ctx: pieceContext({ systems: systems.map((s) => ({ key: s.key, name: s.name, capabilities: s.capabilities as string[], active: s.active })), actors: actors.map((a) => ({ key: a.key, name: a.name, kind: "agent" as const })) }),
    },
  );
  return { job: { key: wf.key, name: wf.name }, steps, ready: steps.every((s) => s.missing.length === 0) };
}
