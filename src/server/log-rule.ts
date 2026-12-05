import { isConfirmed } from "@/core/run-state";
import type { NodeStates } from "@/core/workflow-pure";

/**
 * D216 · THE LOGGING RULE, the site's side of it (the runners' own prompts are out of the site's reach, so the site asks and marks — it never refuses a record).
 *  1. a slot nobody logged: the doer is asked (the watchdog opens a request) — `src/core/watch-plan.ts` (`ask_log`).
 *  2. a run that ended `ok` with a step the agent said done and showed nothing for: the step is marked «بلا دليل» and ONE request stays open for the run until the proof arrives (steps never sent are only named in the reply, item 3).
 *  3. a run that ended `ok` while steps of `get_jobs` were never sent: the reply names them (`missing_steps`).
 * Pure words and pure checks; the writing is `handoffs.ts` (`syncProofRequest`) and `workflows.ts` (`logRun`).
 */
export interface StepsOfJob {
  nodes: readonly { id: string; type: string; disabled?: boolean }[];
}

/** The steps `get_jobs` hands out (every one that is not the trigger and not switched off), in the job's order. */
export const agentStepIds = (graph: StepsOfJob): string[] => graph.nodes.filter((n) => n.type !== "trigger" && !n.disabled).map((n) => n.id);

/** The steps that were never sent: no state at all, or only the site's guess made when the run ended (`inferred`). */
export function neverSentIds(graph: StepsOfJob, states: NodeStates | null | undefined): string[] {
  return agentStepIds(graph).filter((id) => {
    const s = states?.[id];
    return !s || s.inferred === true;
  });
}

/** The steps the agent reported done and came with neither a proof nor a note (a proof sent earlier for the same step counts: it is kept). */
export function noProofIds(graph: StepsOfJob, states: NodeStates | null | undefined): string[] {
  return agentStepIds(graph).filter((id) => {
    const s = states?.[id];
    return s?.status === "done" && s.inferred !== true && !isConfirmed(s);
  });
}

/** «الخطوات دي ما انبعتت أبداً: s2، s3» — in the reply to a run that ended `ok` — empty when nothing is missing. */
export const missingStepsSentence = (ids: readonly string[]): string => (ids.length ? `الخطوات دي ما انبعتت أبداً: ${ids.join("، ")} — ابعتها مع proof بعدين.` : "");

/** the request that waits for the proof: «ابعت الدليل لـ: s1، s3» */
export const proofAskTitle = (ids: readonly string[]): string => `ابعت الدليل لـ: ${ids.join("، ")}`.slice(0, 160);

/** the request a slot nobody logged opens: «سجّل تشغيلة «المهمة» 15:56» */
export const logAskTitle = (name: string, hhmm: string): string => `سجّل تشغيلة «${name}» ${hhmm}`.slice(0, 160);
