import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { proposePlan } from "@/server/goal-plan";
import { GoalRefused } from "@/server/goals";

export const dynamic = "force-dynamic";

/** POST /api/goals/:key/propose — «كيف نوصل؟»: the plan, from the assistant when it is connected (else the ready template). It makes nothing: the owner reads it and decides. */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    try {
      return NextResponse.json({ ok: true, proposal: await proposePlan(key, caller) });
    } catch (e) {
      if (e instanceof GoalRefused) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
