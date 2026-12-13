/**
 * A RUN THAT WAITS FOR THE OWNER IS NOT «واقفة» (T6 · D157) — pure. A job that logs `waiting` while the step it waits on is the owner's approval («موافقة أحمد») is doing exactly
 * what it should: nobody is late, nobody broke anything, the owner is the one who has to press. Called «واقفة — بدها حدا» it rang the phone every time, like a job that fell over.
 * So the site tells the two apart (v7 · 1-B: the owner's own word, D242): a run that waits on the OWNER is «بانتظار قرارك» — shown as such, counted in the hourly digest — and only a run that waits on a step
 * that nobody took (a handoff, a failed step, no word at all) is «واقفة».
 *
 * The step it waits on is told from what the run itself said and from the drawing of the job:
 *   1. a step the agent logged as `approval` → the owner (the same rule the screens already use);
 *   2. else the FIRST step, in the order they run, that has not ended (not done · failed · skipped), when that step is an approval step of the drawing (type `approval`, the piece «موافقة»);
 *   3. else nothing says it is the owner: «واقفة».
 * A step the agent logged as `handoff` is somebody else's: it makes the run «واقفة» even if a later step is an approval.
 */
import { stepOrder, type NodeStates } from "./workflow-pure";
import type { WfGraph } from "./workflow";

/** The word of a run that waits on the owner. */
export const OWNER_WAIT_WORD = "بانتظار قرارك";

export type WaitOn = "owner" | "step";

type Graph = Pick<WfGraph, "nodes" | "edges">;
const ENDED = new Set(["done", "failed", "skipped"]);

/** What a `waiting` run waits on. `null` for a run that is not waiting. `graph` is the drawing the run began with (left out: only what the run itself logged is read). */
export function waitingOn(run: { status: string; nodeStates?: NodeStates | null }, graph?: Graph | null): WaitOn | null {
  if (run.status !== "waiting") return null;
  const states = run.nodeStates ?? {};
  const logged = Object.values(states);
  if (logged.some((s) => s.status === "handoff")) return "step";
  if (logged.some((s) => s.status === "approval")) return "owner";
  if (!graph) return "step";
  const steps = stepOrder({ nodes: [...graph.nodes], edges: [...graph.edges] } as WfGraph).filter((n) => n.type !== "trigger" && !n.disabled);
  const current = steps.find((n) => !ENDED.has(states[n.id]?.status ?? ""));
  return current?.type === "approval" ? "owner" : "step";
}

/** True when the run waits on the owner — the one question the watchdog and the lanes ask. */
export const waitsOnOwner = (run: { status: string; nodeStates?: NodeStates | null }, graph?: Graph | null): boolean => waitingOn(run, graph) === "owner";
