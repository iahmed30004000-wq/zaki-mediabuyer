/**
 * THE WINDOW OF A TASK, the server half (v7 · step 2, D244): the two settings read safely, the window a new task starts with, and the measured length written when a run ends well.
 * Pure rules: src/core/task-window.ts. One query per good run that ends — never one per task per minute.
 */
import { actualMinutes, ACTUAL_RUNS } from "@/core/job-sheet-actual";
import { doerKindOf, silenceRuleOf, startingWindow, windowStartsOf, type SilenceRule, type WindowStart, type WindowStarts } from "@/core/task-window";
import { db } from "./db";
import { getSetting } from "./settings";

export async function loadWindowStarts(): Promise<WindowStarts> {
  return windowStartsOf(await getSetting("tasks.window_start"));
}

export async function loadSilenceRule(): Promise<SilenceRule> {
  return silenceRuleOf(await getSetting("tasks.silence_rule"));
}

/** The window a new task starts with, from the kind of its doer. */
export async function startingWindowFor(j: { recipe?: string | null; wake?: string | null; assigneeKey?: string | null }): Promise<WindowStart> {
  return startingWindow(doerKindOf(j), await loadWindowStarts());
}

/**
 * A run of this task ended well: the task's measured length is the mean of its last good runs, written on the task (only when it changed). A failure here never undoes the run.
 * A run with no end time is not one of the runs (src/core/job-sheet-actual.ts).
 */
export async function recordMeasured(workflowId: string): Promise<void> {
  try {
    // under one lock per task: two runs that end together each read the other's end, so the later write is never a stale mean
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`measured:${workflowId}`}))`;
      const runs = await tx.workflowRun.findMany({ where: { workflowId, status: "ok", finishedAt: { not: null } }, orderBy: { startedAt: "desc" }, take: ACTUAL_RUNS * 2, select: { status: true, startedAt: true, finishedAt: true } });
      const job = actualMinutes(runs).job;
      if (!job) return;
      const now = await tx.workflow.findUnique({ where: { id: workflowId }, select: { measuredMin: true, measuredRuns: true } });
      if (now && now.measuredMin === job.min && now.measuredRuns === job.n) return;
      // written in plain SQL on purpose: `updatedAt` of a task is the token an edit from the task page carries (a save made on a stale page is refused), and a run ending must never make the owner's save conflict
      await tx.$executeRaw`UPDATE "Workflow" SET "measuredMin" = ${job.min}, "measuredRuns" = ${job.n} WHERE "id" = ${workflowId}`;
    });
  } catch (e) {
    console.error("measured length not written:", e instanceof Error ? e.message : e);
  }
}

/** The window columns a NEW task is created with (its kind of doer's starting numbers, from the settings: today's until the owner types his own). */
export async function startingColumns(j: { recipe?: string | null; wake?: string | null; assigneeKey?: string | null }): Promise<{ graceMin: number; maxRunMin: number }> {
  const w = await startingWindowFor(j);
  return { graceMin: w.graceMin, maxRunMin: w.silenceMin };
}
