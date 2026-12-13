import { NextResponse } from "next/server";
import { z } from "zod";
import { GraphSchema } from "@/core/workflow";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { markSafeTwice } from "@/server/stuck-rule";

export const dynamic = "force-dynamic";

const Body = z.object({ job: z.string().trim().min(1).max(60), node: z.string().trim().min(1).max(40), on: z.boolean() }).strict();

/** PUT /api/tasks/safe-twice — «ممكن تنعاد بأمان» on one step of a task (v7 · step 3-B, D246). The OWNER's mark only: no agent token reaches it, so a doer cannot mark its own step. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "ناقص اسم المهمة أو الخطوة");
    const wf = await db.workflow.findUnique({ where: { key: b.data.job }, select: { graph: true, archivedAt: true } });
    const g = wf && !wf.archivedAt ? GraphSchema.safeParse(wf.graph) : null;
    if (!g?.success || !g.data.nodes.some((n) => n.id === b.data.node)) throw new HttpError(404, "ما لقيت هالخطوة بهالمهمة");
    await markSafeTwice(b.data.job, b.data.node, b.data.on, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
