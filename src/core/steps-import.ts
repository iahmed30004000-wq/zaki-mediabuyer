/**
 * STEPS FOR MANY TASKS AT ONCE (audit A16, D129) — pure. A drafted list «task key → steps» is pasted, looked at, then written: only into a task that has no
 * step yet (what somebody wrote is never written over). A line that could not be grounded in anything is kept as «ناقص: …», so it is seen, not guessed.
 */
import { z } from "zod";
import { draftGraph, type DraftStep } from "./job-draft";
import type { Executor, WfGraph } from "./workflow";

export const IMPORT_VERBS = ["read", "compare", "do", "wait_me", "tell", "missing"] as const;
export const StepsMap = z
  .object({
    steps: z.record(
      z.string().regex(/^[a-z0-9-]{2,60}$/),
      z.array(z.object({ verb: z.enum(IMPORT_VERBS), text: z.string().trim().min(1).max(100) }).strict()).min(1).max(20),
    ),
  })
  .strict();
export type StepsMapT = z.infer<typeof StepsMap>;

export interface StepsJob {
  key: string;
  name: string;
  graph: WfGraph;
}

export interface StepsPlan {
  add: { key: string; name: string; steps: number; missing: number }[];
  /** tasks that already have steps: left as they are */
  kept: { key: string; name: string }[];
  unknown: string[];
}

export const hasSteps = (g: Pick<WfGraph, "nodes">): boolean => g.nodes.some((n) => n.type !== "trigger");

export function planSteps(jobs: readonly StepsJob[], map: StepsMapT): StepsPlan {
  const by = new Map(jobs.map((j) => [j.key, j]));
  const plan: StepsPlan = { add: [], kept: [], unknown: [] };
  for (const [key, steps] of Object.entries(map.steps)) {
    const j = by.get(key);
    if (!j) plan.unknown.push(key);
    else if (hasSteps(j.graph)) plan.kept.push({ key, name: j.name });
    else plan.add.push({ key, name: j.name, steps: steps.filter((s) => s.verb !== "missing").length, missing: steps.filter((s) => s.verb === "missing").length });
  }
  return plan;
}

/** The task's drawing with these steps after its own start. A «missing» line reads as itself («ناقص: …»), with no verb in front. */
export function stepsGraph(job: Pick<StepsJob, "graph">, executor: Executor, steps: StepsMapT["steps"][string]): WfGraph {
  const trigger = job.graph.nodes.find((n) => n.type === "trigger");
  const drafts: DraftStep[] = steps.map((s) => ({ verb: s.verb === "missing" ? "read" : s.verb, text: s.text }));
  const g = draftGraph(drafts, { executor, triggerLabel: trigger?.label ?? "بداية" });
  const rest = g.nodes.filter((n) => n.type !== "trigger").map((n, i) => (steps[i]!.verb === "missing" ? { ...n, label: steps[i]!.text.slice(0, 120) } : n));
  const start = g.nodes.find((n) => n.type === "trigger")!;
  return { ...g, nodes: [trigger ? { ...trigger, id: start.id } : start, ...rest] };
}
