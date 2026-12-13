import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { RunRefused, SlotOverlap, WorkflowConflict, WorkflowPatch, runsOf, updateWorkflow } from "@/server/workflows";
import { DeleteRefused, deleteWorkflowPermanently } from "@/server/workflow-delete";
import { sheetGaps } from "@/core/job-sheet";
import { loadBook } from "@/server/topics";
import { isDemo } from "@/core/readiness";

export const dynamic = "force-dynamic";

/** GET /api/workflow/:key?status=failed — the run history of one workflow. */
export async function GET(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("work.view");
    const status = new URL(req.url).searchParams.get("status") ?? undefined;
    return NextResponse.json({ runs: await runsOf(params.key, { status, role: caller.role }) });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * PATCH /api/workflow/:key — the owner edits a workflow, or switches it off (the kill switch of that job). Nothing is deleted.
 * `baseVersion` (the version of the drawing the page loaded) and `baseUpdatedAt` make it safe: if somebody saved since, the answer is 409 and nothing is written.
 */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = WorkflowPatch.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم: " + parsed.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    try {
      const card = await updateWorkflow(params.key, parsed.data, { type: "user", id: caller.id }, new Date(), { warnOverlap: true });
      if (!card && !parsed.data.archived) throw new HttpError(404, "المهمة مش موجود");
      // T10: what the sheet cannot say yet (a result topic nobody wrote in the register): sentences, never a refusal
      const gaps = card && parsed.data.graph ? sheetGaps(parsed.data.graph, await loadBook().catch(() => null)) : [];
      return NextResponse.json({ ok: true, workflow: card, ...(gaps.length ? { gaps } : {}) });
    } catch (e) {
      if (e instanceof WorkflowConflict) throw new HttpError(409, e.message);
      // v7 · 4-B: not saved yet — the page asks «احفظ رغم هيك؟» and sends it again with `overlapOk`
      if (e instanceof SlotOverlap) return NextResponse.json({ error: e.message, overlap: e.names }, { status: 409 });
      if (e instanceof RunRefused) throw new HttpError(400, e.message);
      if (e instanceof ZodError) throw new HttpError(400, "الرسم مش صحيح");
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * DELETE /api/workflow/:key — the task, its versions, its runs and its requests, for good (D85). The owner only; refused while a run of it is going. Archiving (PATCH `archived`) is the other way and keeps everything.
 */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    try {
      const gone = await deleteWorkflowPermanently(params.key, { type: "user", id: caller.id });
      if (!gone) throw new HttpError(404, "المهمة مش موجودة");
      return NextResponse.json({ ok: true, deleted: gone });
    } catch (e) {
      if (e instanceof DeleteRefused) throw new HttpError(409, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
