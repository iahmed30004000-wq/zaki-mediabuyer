/**
 * Puts the chains of pieces (src/core/job-chains) into the jobs (T8 · D161). Idempotent and careful: a job is rebuilt only while its steps are still the original free text; it keeps its key, number, schedule and
 * trigger, and the old step ids; the new version is saved the way every change to a drawing is (the old version stays in the history). The mode stays what it was («عارض»), and since the version changed it needs a new
 * passed «جرّب» before «منفّذ» (D145). Objects the chain reads are added once, never changed.
 */
import { chainGraph, chainState, type JobChain } from "@/core/job-chains";
import { JOB_CHAINS } from "@/core/job-chains/index";
import { GraphSchema } from "@/core/workflow";
import type { Actor } from "./audit";
import { db } from "./db";
import { updateWorkflow } from "./workflows";

export type ChainOutcome = { key: string; state: "converted" | "already" | "changed" | "missing" };

async function ensureObjects(chain: JobChain): Promise<void> {
  for (const o of chain.objects ?? []) {
    const have = await db.systemObject.findFirst({ where: { system: o.system, capability: o.capability, label: o.label } });
    if (!have) await db.systemObject.create({ data: { system: o.system, capability: o.capability, label: o.label, ref: o.ref, permission: "green", active: true } });
  }
}

export async function applyJobChains(actor: Actor = { type: "system" }, only?: readonly string[]): Promise<ChainOutcome[]> {
  const out: ChainOutcome[] = [];
  for (const chain of JOB_CHAINS) {
    if (only && !only.includes(chain.key)) continue;
    const wf = await db.workflow.findUnique({ where: { key: chain.key } });
    const graph = wf && !wf.archivedAt ? GraphSchema.safeParse(wf.graph) : null;
    if (!wf || !graph?.success) {
      out.push({ key: chain.key, state: "missing" });
      continue;
    }
    const state = chainState(chain, graph.data);
    if (state !== "convert") {
      out.push({ key: chain.key, state });
      continue;
    }
    const next = chainGraph(chain, graph.data);
    if (!next) {
      out.push({ key: chain.key, state: "changed" });
      continue;
    }
    await ensureObjects(chain);
    await updateWorkflow(chain.key, { graph: next, baseVersion: wf.version, note: "قطع ليغو: المهمة صارت سلسلة قطع (نفس الرقم ونفس الموعد)" }, actor);
    out.push({ key: chain.key, state: "converted" });
  }
  return out;
}
