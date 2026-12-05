import { isConfirmed, isUnconfirmed } from "./run-state";
import type { NodeState } from "./workflow-pure";

/**
 * D212 · the proof counter (read only, for `/api/health`): of the steps reported DONE in the last 24 hours, how many came with a proof or a note (green) and how many came with nothing (grey, «ما وصل تأكيد»), per task.
 * D216: next to them, `missed` — the runs the site had to write «فاتت» because nothing was logged for the slot. It only counts what the runs already say (`isConfirmed` / `isUnconfirmed`, the same words the task page draws); it writes nothing and has no screen.
 */
export interface ProofRow {
  task: string;
  green: number;
  grey: number;
  /** D216: slots that passed with nothing logged («فاتت بلا تسجيل») */
  missed: number;
}
export interface ProofCount {
  windowHours: number;
  green: number;
  grey: number;
  missed: number;
  tasks: ProofRow[];
}

export function countProof(runs: readonly { task: string; nodeStates: unknown; status?: string }[], windowHours = 24): ProofCount {
  const by = new Map<string, ProofRow>();
  const rowOf = (task: string): ProofRow => by.get(task) ?? { task, green: 0, grey: 0, missed: 0 };
  for (const r of runs) {
    if (r.status === "missed") {
      const row = rowOf(r.task);
      row.missed += 1;
      by.set(r.task, row);
      continue;
    }
    const states = r.nodeStates && typeof r.nodeStates === "object" ? (r.nodeStates as Record<string, NodeState>) : {};
    for (const s of Object.values(states)) {
      if (!s || typeof s !== "object") continue;
      const hit = isConfirmed(s) ? "green" : isUnconfirmed(s) ? "grey" : null;
      if (!hit) continue;
      const row = rowOf(r.task);
      row[hit] += 1;
      by.set(r.task, row);
    }
  }
  const tasks = [...by.values()].sort((a, b) => a.task.localeCompare(b.task));
  return { windowHours, green: tasks.reduce((n, t) => n + t.green, 0), grey: tasks.reduce((n, t) => n + t.grey, 0), missed: tasks.reduce((n, t) => n + t.missed, 0), tasks };
}
