import { NextResponse } from "next/server";
import { isRecipeName } from "@/core/recipes";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { HandoffRefused, requestRun } from "@/server/handoffs";
import { loadJob } from "@/server/job-map";
import { RecipeRefused, runRecipe } from "@/server/recipes";
import { isDemo } from "@/core/readiness";
import { db } from "@/server/db";
import { dispatchRoutine } from "@/server/routine";
import { engineOff, isEngineJob, queueEngineRun } from "@/server/engine";
import { modeOf, runsBySite } from "@/core/job-mode";
import { ExecRefused, executeWorkflow, realDeps } from "@/server/step-exec";

export const dynamic = "force-dynamic";

/**
 * POST /api/workflow/:key/run — «شغّل هلق». The app does not run an agent's jobs: Claude does. This hands the job to Claude through the
 * handoff queue (one request at a time per workflow); Claude takes it, runs it and logs its steps, and the card moves.
 * The one exception is a job that is one of the site's own recipes (v6 · P4-2): nobody in the queue could take it, so the site carries it out right now (read · compare · tell) and answers with how it ended.
 * It spends nothing and changes nothing on Meta — anything that needs the owner's yes still asks for it.
 */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("work.control");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    try {
      const job = await loadJob(params.key);
      if (job && !job.archivedAt && job.wake === "site_run" && isRecipeName(job.recipe)) {
        const r = await runRecipe(job.key, { type: "user", id: caller.id });
        return NextResponse.json({ ok: true, created: true, site: true, status: r.status, summary: r.summary, runId: r.runId });
      }
      // A16: a task of the site's goes to the engine's queue — one waiting or going run at a time
      if (job && !job.archivedAt && isEngineJob(job)) {
        if (!job.enabled) throw new HttpError(409, "هالمهمة مطفية — شغّلها أول");
        const open = await db.workflowRun.findFirst({ where: { workflowId: job.id, status: { in: ["queued", "running"] } }, select: { id: true } });
        const runId = open?.id ?? (await queueEngineRun(job.key, `manual-${Date.now()}`, { trigger: "manual" }));
        return NextResponse.json({ ok: true, created: !open, runId, routine: engineOff() ?? (open ? "في تشغيل بالدور من قبل" : "انحط بالدور — المحرّك بيبلّش خلال دقيقة") });
      }
      // T4 · D145: a job in «منفّذ» mode is run by the site itself right now: the steps it can, then the rest dropped into the queue for Claude, Muse or a person. A job it has nothing to run in goes to the queue as a whole, as always.
      if (job && !job.archivedAt && runsBySite(modeOf(job.mode)) && !job.recipe) {
        try {
          const x = await executeWorkflow(job.key, { type: "user", id: caller.id }, realDeps(), { trigger: "manual" });
          return NextResponse.json({ ok: true, created: true, site: true, status: x.status, ran: x.ran, ...(x.handedOver ? { handedOver: x.handedOver } : {}) });
        } catch (e) {
          if (!(e instanceof ExecRefused && e.status === 400)) throw e;
        }
      }
      const r = await requestRun(params.key, { type: "user", id: caller.id });
      // A16: a press goes to the Claude routine at once (the same request never twice); a failure to send never undoes the request
      const sent = r.handoff.assignee === "claude" ? await dispatchRoutine(new Date(), { handoffId: r.handoff.id }).catch(() => null) : null;
      const run = r.handoff.runRef && job ? await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: job.id, ref: r.handoff.runRef } }, select: { id: true } }).catch(() => null) : null;
      return NextResponse.json({ ok: true, created: r.created, ...(r.since ? { since: r.since } : {}), handoff: r.handoff, runId: run?.id ?? null, routine: sent?.note ?? null });
    } catch (e) {
      if (e instanceof HandoffRefused || e instanceof RecipeRefused || e instanceof ExecRefused) throw new HttpError(e.status, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
