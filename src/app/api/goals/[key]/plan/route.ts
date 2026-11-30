import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { GoalRefused, acceptPlan } from "@/server/goals";
import { DraftRefused } from "@/server/jobs-create";

export const dynamic = "force-dynamic";

/** POST /api/goals/:key/plan — the owner said yes to «كيف نوصل؟»: the plan becomes a task. Nothing is made before this. */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    try {
      return NextResponse.json({ ok: true, ...(await acceptPlan(key, { type: "user", id: caller.id })) }, { status: 201 });
    } catch (e) {
      if (e instanceof GoalRefused || e instanceof DraftRefused) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
