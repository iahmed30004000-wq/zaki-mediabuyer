import { isConfirmed, isUnconfirmed } from "./run-state";
import type { NodeState } from "./workflow-pure";

/**
 * D212 · the proof counter (read only, for `/api/health`): of the steps reported DONE in the last 24 hours, how many came with a proof or a note (green) and how many came with nothing (grey, «ما وصل تأكيد»), per task.
 * It only counts what the runs already say (`isConfirmed` / `isUnconfirmed`, the same words the task page draws); it writes nothing and has no screen.
 */
export interface ProofRow {
  task: string;
  green: number;
  grey: number;
}
export interface ProofCount {
  windowHours: number;
  green: number;
  grey: number;
  tasks: ProofRow[];
}

export function countProof(runs: readonly { task: string; nodeStates: unknown }[], windowHours = 24): ProofCount {
  const by = new Map<string, ProofRow>();
  for (const r of runs) {
    const states = r.nodeStates && typeof r.nodeStates === "object" ? (r.nodeStates as Record<string, NodeState>) : {};
    for (const s of Object.values(states)) {
      if (!s || typeof s !== "object") continue;
      const hit = isConfirmed(s) ? "green" : isUnconfirmed(s) ? "grey" : null;
      if (!hit) continue;
      const row = by.get(r.task) ?? { task: r.task, green: 0, grey: 0 };
      row[hit] += 1;
      by.set(r.task, row);
    }
  }
  const tasks = [...by.values()].sort((a, b) => a.task.localeCompare(b.task));
  return { windowHours, green: tasks.reduce((n, t) => n + t.green, 0), grey: tasks.reduce((n, t) => n + t.grey, 0), tasks };
}
