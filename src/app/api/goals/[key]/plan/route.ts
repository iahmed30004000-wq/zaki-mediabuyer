import { NextResponse } from "next/server";
import { JobDraftSchema } from "@/core/job-draft";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { GoalRefused, acceptPlan } from "@/server/goals";
import { DraftRefused } from "@/server/jobs-create";

export const dynamic = "force-dynamic";

/** POST /api/goals/:key/plan — the owner said yes to «كيف نوصل؟»: the plan becomes a task. Nothing is made before this. */
export async function POST(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const body = (await req.json().catch(() => null)) as { draft?: unknown } | null;
    const parsed = body?.draft ? JobDraftSchema.safeParse(body.draft) : null;
    if (body?.draft && !parsed?.success) return NextResponse.json({ ok: false, error: "الخطة مش مفهومة" }, { status: 400 });
    try {
      return NextResponse.json({ ok: true, ...(await acceptPlan(key, { type: "user", id: caller.id }, new Date(), parsed?.success ? (parsed.data as never) : null)) }, { status: 201 });
    } catch (e) {
      if (e instanceof GoalRefused || e instanceof DraftRefused) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
