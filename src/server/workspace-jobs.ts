/**
 * THE CARD OF A RECURRING TASK (D134, the owner's rule of 30/11): a run that succeeds moves the task's card to «خلصت», and on the next round the card goes back
 * to «مجدولة». A run that failed or is stuck moves nothing: the card stays where it is. A one-time task stays «خلصت». The owner picks the two columns once;
 * nothing moves before that, and no run that ended before it moves anything. The door has no comment yet, so nothing is written on the card.
 */
import { moveKey } from "@/core/workspace-w2";
import { audit } from "./audit";
import { db } from "./db";
import { getSetting } from "./settings";
import type { DoorDeps } from "./workspace";
import { call } from "./workspace-w2";

export interface JobColumns {
  boardId: string | null;
  done: string | null;
  planned: string | null;
  /** only runs that ended after the columns were saved move a card */
  since: string | null;
}

export const jobColumns = async (): Promise<JobColumns> => ({ boardId: null, done: null, planned: null, since: null, ...((await getSetting("workspace.jobs")) as Partial<JobColumns>) });

export interface JobCardsResult {
  moved: number;
  returned: number;
  failed: number;
  /** the code of the last refusal, for the integration status */
  problem?: string;
}

/** the door allows 60 requests a minute; the rest waits for the next round */
const MOVES = 20;
const LOOK_BACK_MS = 24 * 3_600_000;

export async function moveJobCards(d: DoorDeps, now = new Date()): Promise<JobCardsResult> {
  const out: JobCardsResult = { moved: 0, returned: 0, failed: 0 };
  const cfg = await jobColumns();
  if (!cfg.done || !cfg.planned || !cfg.since) return out;
  const jobs = new Map((await db.workflow.findMany({ where: { wsCardId: { not: null }, archivedAt: null }, select: { id: true, key: true, kind: true, wsCardId: true } })).map((w) => [w.id, w]));
  if (!jobs.size) return out;
  let budget = MOVES;

  /** one move; «retry» = Workspace did not answer: the run is left as it was, and the round ends */
  const move = async (runId: string, job: { key: string; wsCardId: string | null }, columnId: string, to: "done" | "back" | "stays"): Promise<"ok" | "no" | "retry"> => {
    budget--;
    const r = await call(d, "POST", `/api/v1/tasks/${encodeURIComponent(job.wsCardId!)}/move`, { columnId }, moveKey(`run-${runId}-${to === "back" ? "back" : "done"}`));
    if (!r.ok && (r.status >= 500 || r.status === 429 || r.status === 403)) {
      out.failed++;
      out.problem = r.code ?? String(r.status);
      return "retry";
    }
    await db.workflowRun.update({ where: { id: runId }, data: { wsCard: r.ok ? to : `no:${r.status}` } });
    await audit({ type: "system", id: "workspace.jobs" }, "task.workspace.card", { type: "workflow", id: job.key }, { after: { run: runId, to, status: r.status, ...(r.code ? { code: r.code } : {}) } });
    if (r.ok) return "ok";
    out.failed++;
    out.problem = r.code ?? String(r.status);
    return "no";
  };

  // 1) a card shown «خلصت» since an earlier round goes back to «مجدولة»
  const shown = await db.workflowRun.findMany({ where: { wsCard: "done", workflowId: { in: [...jobs.keys()] } }, orderBy: { finishedAt: "asc" }, take: MOVES });
  for (const run of shown) {
    if (budget <= 0) return out;
    const answer = await move(run.id, jobs.get(run.workflowId)!, cfg.planned, "back");
    if (answer === "retry") return out;
    if (answer === "ok") out.returned++;
  }

  // 2) the newest ended run of each task: a success moves the card, anything else leaves it
  const from = new Date(Math.max(Date.parse(cfg.since), now.getTime() - LOOK_BACK_MS));
  const ended = await db.workflowRun.findMany({ where: { workflowId: { in: [...jobs.keys()] }, finishedAt: { gte: from }, status: { in: ["ok", "failed", "lost", "missed"] } }, orderBy: { finishedAt: "desc" }, take: 500 });
  const newest = new Map<string, (typeof ended)[number]>();
  for (const run of ended) if (!newest.has(run.workflowId)) newest.set(run.workflowId, run);
  for (const run of newest.values()) {
    if (budget <= 0) break;
    if (run.status !== "ok" || run.wsCard) continue;
    const job = jobs.get(run.workflowId)!;
    const answer = await move(run.id, job, cfg.done, job.kind === "once" ? "stays" : "done");
    if (answer === "retry") break;
    if (answer === "ok") out.moved++;
  }
  return out;
}
