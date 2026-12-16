/**
 * THE APPROVAL PIECE AS A REAL DECISION (LEGO · L12): when the site's run reaches «استنّى موافقتي على …», it creates a real `Approval` (the same card, the same two buttons, «ليش؟» with what happens on «رفض»), the run waits
 * on it, and the owner's answer resumes or stops the chain — as the piece says in «وإذا رفضت». Nothing here approves anything by itself, and nothing runs past the piece before the owner has answered.
 */
import type { Approval } from "@prisma/client";
import { OWNER_WAIT_WORD } from "@/core/owner-wait";
import { IF_REFUSED } from "@/core/pieces";
import type { WfNode } from "@/core/workflow";
import { db } from "./db";
import type { Actor } from "./audit";
import { createHandoff } from "./handoffs";
import { logRun } from "./workflows";

/** The refusal answer the piece chose, or «وقّف» (the safe default). */
export const refusalOf = (node: Pick<WfNode, "otherwise">): (typeof IF_REFUSED)[number] => ((IF_REFUSED as readonly string[]).includes(node.otherwise ?? "") ? node.otherwise : "وقّف") as (typeof IF_REFUSED)[number];

/** Opens the decision for a piece the run has reached, and puts the run (and the piece) to wait on it. Idempotent: the same run and piece is one decision. */
export async function openApprovalGate(wf: { key: string; name: string }, node: WfNode, runRef: string, actor: Actor, now: Date): Promise<{ id: string }> {
  const { requestApproval } = await import("./approvals");
  const r = await requestApproval(
    {
      ref: `gate:${runRef}:${node.id}`,
      title: node.label.slice(0, 160),
      why: `مهمة «${wf.name}» بانتظار قرارك هون وما بتكمّل قبل ما تقرّر`.slice(0, 400),
      urgency: "orange",
      kind: "task_gate",
      analysis: { decision: node.label.slice(0, 600), if_yes: "المهمة بتكمّل من الخطوة اللي بعدها", if_no: `${refusalOf(node)}`.slice(0, 600) },
      workflow: wf.key,
      run_ref: runRef,
      node_id: node.id,
    },
    actor,
    now,
  );
  await logRun({ job: wf.key, ref: runRef, status: "waiting", node: { id: node.id, status: "approval", note: OWNER_WAIT_WORD } }, actor, "ui", now, { site: true });
  return { id: r.approval.id };
}

/**
 * The owner answered a gate of a run the site drives. Approved → the piece is done and the site goes on. Rejected → what «وإذا رفضت» says: stop the run · ask again in an hour (the same decision comes back) · give it back to
 * Claude to change. Anything else (postponed, cancelled) leaves the run waiting. A failure here never undoes the answer.
 */
export async function answerGate(a: Approval, node: WfNode, wf: { key: string; name: string; assigneeKey: string | null }, userId: string, now: Date): Promise<void> {
  const runRef = a.runRef!;
  const actor: Actor = { type: "user", id: userId };
  if (a.status === "approved") {
    await logRun({ job: wf.key, ref: runRef, status: "running", node: { id: node.id, status: "done", note: "المالك وافق" } }, actor, "ui", now, { site: true });
    const { continueRun } = await import("./step-exec");
    await continueRun(wf.key, runRef, actor);
    return;
  }
  if (a.status !== "rejected") return;
  const way = refusalOf(node);
  if (way === "وقّف") {
    await logRun({ job: wf.key, ref: runRef, status: "skipped", node: { id: node.id, status: "skipped", note: "المالك رفض" }, summary: "المالك رفض — وقفت المهمة" }, actor, "ui", now, { site: true, endReason: "owner_skipped" });
    return;
  }
  await logRun({ job: wf.key, ref: runRef, status: "waiting", node: { id: node.id, status: "waiting", note: way === "ذكّرني بعد ساعة" ? "المالك رفض — بنسأله كمان ساعة" : "المالك رفض — رجعت لـClaude يعدّل" } }, actor, "ui", now, { site: true });
  if (way === "ذكّرني بعد ساعة") {
    // the same decision comes back after an hour (a postponed one: it wakes by itself and tells him again)
    const again = `${a.ref ?? `gate:${runRef}:${node.id}`}:again`;
    if (!(await db.approval.findUnique({ where: { ref: again } }))) {
      await db.approval.create({
        data: { ref: again, title: a.title, why: a.why, analysis: a.analysis ?? undefined, options: a.options ?? undefined, urgency: a.urgency, kind: a.kind, source: "workflow", workflowKey: wf.key, runRef, nodeId: node.id, status: "postponed", postponedUntil: new Date(now.getTime() + 3_600_000) },
      });
    }
    return;
  }
  await createHandoff(
    { workflow: wf.key, kind: "needs_input", node: node.id, assignee: "claude", title: `المالك رفض «${node.label}»`.slice(0, 160), need: `${a.decisionNote ? `قال: ${a.decisionNote}. ` : ""}عدّلها وارجع اطلب موافقته.`.slice(0, 500), run_ref: runRef },
    actor,
    now,
  );
}

/** the kind of the gate a «منفّذ بزر تأكيد» job opens before a step that changes or sends something: the site's own (an agent can neither open one nor take its ref) */
export const CONFIRM_KIND = "task_confirm";
export const confirmRef = (runRef: string, nodeId: string): string => `confirm:${runRef}:${nodeId}`;

/**
 * «منفّذ بزر تأكيد»: the site prepared a step that CHANGES or SENDS something and holds it for ONE press by the owner, on the site. His yes does not mark the step done: it lets the SITE run it
 * (the plan reads the approved gate of this run); his no stops the run. Same card as every decision; nothing is sent before he presses.
 */
export async function openConfirmGate(wf: { key: string; name: string }, node: WfNode, runRef: string, actor: Actor, now: Date): Promise<{ id: string }> {
  const { requestApproval } = await import("./approvals");
  const r = await requestApproval(
    {
      ref: confirmRef(runRef, node.id),
      title: `نفّذ «${node.label}»؟`.slice(0, 160),
      why: `مهمة «${wf.name}» جهّزت هالخطوة وبتستنى ضغطتك قبل ما تنفّذها. ما انبعت ولا انغيّر شي لسا.`.slice(0, 400),
      urgency: "orange",
      kind: CONFIRM_KIND,
      analysis: { decision: node.label.slice(0, 600), if_yes: "الموقع بينفّذ هالخطوة بنفسو وبيكمّل المهمة", if_no: "المهمة بتوقف وما بينفّذ شي" },
      workflow: wf.key,
      run_ref: runRef,
      node_id: node.id,
    },
    actor,
    now,
  );
  await logRun({ job: wf.key, ref: runRef, status: "waiting", node: { id: node.id, status: "approval", note: OWNER_WAIT_WORD } }, actor, "ui", now, { site: true });
  return { id: r.approval.id };
}

/** The owner pressed on a confirm gate. Yes → the run goes on and the site runs the step (the gate is read when the plan is made). No → the run stops. Anything else leaves it waiting. A failure here never undoes the answer. */
export async function answerConfirm(a: Approval, wf: { key: string }, userId: string, now: Date): Promise<void> {
  const runRef = a.runRef!;
  const actor: Actor = { type: "user", id: userId };
  // only the site's own gate counts (an agent's look-alike never makes the site run anything)
  if (a.source === "mcp" || a.requestedBy || !a.ref?.startsWith("confirm:")) return;
  if (a.status === "approved") {
    // the run is resumed directly (a scheduled run has a «slot-…» ref and a job whose clock is not the site's run: `continueRun` would leave it waiting)
    try {
      const { executeWorkflow, realDeps, ExecRefused } = await import("./step-exec");
      await executeWorkflow(wf.key, actor, realDeps(), { ref: runRef, resume: true }).catch((e) => {
        if (!(e instanceof ExecRefused)) throw e;
      });
    } catch (e) {
      console.error("confirm gate: the run could not go on:", e instanceof Error ? e.message : e);
    }
    return;
  }
  if (a.status !== "rejected") return;
  await logRun({ job: wf.key, ref: runRef, status: "skipped", node: { id: a.nodeId!, status: "skipped", note: "المالك رفض التنفيذ" }, summary: "المالك رفض التنفيذ — وقفت المهمة" }, actor, "ui", now, { site: true, endReason: "owner_skipped" });
}
