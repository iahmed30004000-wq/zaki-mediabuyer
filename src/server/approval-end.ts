/**
 * ONE FUNCTION ENDS A REQUEST TOGETHER WITH THE RUN IT HELD (v7 · 1-B, D242). It is safe to run twice, and both sweeps call it: the page that reads approvals (`refreshApprovals`) and the clock
 * (`expire_approval`, src/jobs/watchdog.ts). Before this, a page ended an expiring request by itself and the clock only met requests still open, so a request a page ended first left its run waiting for ever.
 *
 * What ending means (src/core/approval-end.ts): the request closes as «انتهى يومها بلا قرار» / «انتهى وقتها بلا قرار» (or «انتخطّت: إجا طلب أجدد» when a newer one came), the run it held ends as skipped for that
 * reason, and nothing is published or sent. It can end a request and NEVER approve one. A request that no slot opened keeps what it always had: `expired`, and its run is not touched (a spend increase, a launch…).
 */
import type { Approval } from "@prisma/client";
import { END_REASON, ENDED_WORD, endOfRequest, isEndedStatus, type EndedStatus } from "@/core/approval-end";
import { isTerminalRun } from "@/core/run-state";
import { db } from "./db";
import { audit, type Actor } from "./audit";
import { logRun } from "./workflows";

const SYSTEM: Actor = { type: "system", id: "watchdog" };
const OPEN = ["pending", "postponed"];

export type EndResult = "ended" | "already" | "none";

/** The run a request is tied to, when that run is a scheduled slot (the only kind whose requests end this way). */
async function slotRunOf(a: Pick<Approval, "workflowKey" | "runRef">) {
  if (!a.workflowKey || !a.runRef) return null;
  const wf = await db.workflow.findUnique({ where: { key: a.workflowKey } });
  if (!wf) return null;
  const run = await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: a.runRef } } });
  return run && run.trigger === "schedule" ? { wf, run } : null;
}

/**
 * Ends the request `id` (`how`: its time ran out · a newer one came) and the run it held. Returns «ended» when this call ended it, «already» when it was ended (or answered) before — in which case it still
 * makes sure the run it held is not left waiting — and «none» when there is no such request.
 */
export async function endApprovalWithRun(id: string, how: "time" | "superseded", now: Date, actor: Actor = SYSTEM): Promise<EndResult> {
  const a = await db.approval.findUnique({ where: { id } });
  if (!a) return "none";
  const tied = await slotRunOf(a);
  const status: EndedStatus | "expired" | null = isEndedStatus(a.status)
    ? a.status
    : how === "superseded" && tied
      ? "superseded"
      : tied
        ? (endOfRequest(tied.wf, tied.run.scheduledFor ?? tied.run.startedAt)?.status ?? "ended_time")
        : how === "time"
          ? "expired"
          : null;
  if (!status) return "already";

  let result: EndResult = "already";
  if (OPEN.includes(a.status)) {
    const won = await db.approval.updateMany({
      where: { id, status: { in: OPEN } },
      data: { status, decidedAt: now, ...(status === "expired" ? {} : { decisionNote: ENDED_WORD[status] }) },
    });
    if (won.count) result = "ended";
  }
  // the run it held ends with it — also when an earlier pass ended the request and stopped before the run (nothing is left waiting for ever)
  // (only a request that is ENDED — by this call or an earlier one — takes its run with it: one the owner answered, or that merely expired, never does)
  const endedNow = result === "ended" || isEndedStatus(a.status);
  if (tied && endedNow && status !== "expired" && !isTerminalRun(tied.run.status)) {
    const fresh = await db.workflowRun.findUnique({ where: { id: tied.run.id } });
    if (fresh && !isTerminalRun(fresh.status)) {
      const word = ENDED_WORD[status];
      await logRun(
        { job: tied.wf.key, ref: tied.run.ref, status: "skipped", ...(a.nodeId ? { node: { id: a.nodeId, status: "skipped", note: word } } : {}), summary: word },
        actor,
        "ui",
        now,
        { site: true, endReason: END_REASON[status] },
      );
      if (result === "already") result = "ended";
    }
  }
  if (result === "ended") await audit(actor, "approval.end", { type: "approval", id }, { after: { status, run: tied?.run.ref ?? null, job: a.workflowKey } });
  return result;
}
