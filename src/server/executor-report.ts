/** What an executor says over plain HTTP (audit A16, D130): the run it was given — taken, stepped, ended — through the same writers as MCP. */
import { z } from "zod";
import { actorOwnsAssignee } from "@/core/handoff";
import { db } from "./db";
import { claimHandoff, completeHandoff, HandoffRefused } from "./handoffs";
import { logRun, LogRunInput } from "./workflows";

export const ReportBody = z
  .object({
    job: LogRunInput.shape.job,
    run: z.string().trim().min(1).max(80),
    status: z.enum(["running", "ok", "failed"]),
    summary: LogRunInput.shape.summary,
    report: LogRunInput.shape.report,
    metrics: LogRunInput.shape.metrics,
    node: LogRunInput.shape.node,
  })
  .strict();
export type ReportBodyT = z.infer<typeof ReportBody>;

export async function reportFromExecutor(b: ReportBodyT, who: { actorKey: string; tokenName: string }, now = new Date()) {
  const wf = await db.workflow.findUnique({ where: { key: b.job }, select: { id: true, key: true, enabled: true } });
  if (!wf) throw new HandoffRefused("المهمة مش موجودة", 404);
  const request = await db.handoff.findFirst({ where: { workflowKey: wf.key, runRef: b.run }, orderBy: { createdAt: "desc" } });
  // only a run that was asked of this executor
  if (!request || !actorOwnsAssignee(who.actorKey, request.assignee)) throw new HandoffRefused("هالتشغيل مش مطلوب من هالمنفّذ", 403);
  const actor = { type: "agent" as const, id: `exec:${who.tokenName}`.slice(0, 60) };
  // the first word takes the request (and its turn: an executor that is full is told to wait)
  if (request.status === "open") await claimHandoff(request.id, who.tokenName, actor, now, { actorKey: who.actorKey });
  const r = await logRun({ job: wf.key, ref: b.run, status: b.status, summary: b.summary, report: b.report, metrics: b.metrics, node: b.node }, actor, "n8n", now, { actorKey: who.actorKey });
  if (b.status !== "running") {
    const open = await db.handoff.findUnique({ where: { id: request.id }, select: { status: true, doneBy: true } });
    if (open && (open.status === "claimed" || (open.status === "done" && open.doneBy === "auto"))) await completeHandoff(request.id, { note: b.summary?.slice(0, 300) }, who.tokenName, actor, now, { actorKey: who.actorKey });
  }
  return { status: r.run.status, enabled: wf.enabled, stop: r.stop };
}
