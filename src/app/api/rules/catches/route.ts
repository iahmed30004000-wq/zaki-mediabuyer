import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadRuleCatches } from "@/server/rule-catches";

export const dynamic = "force-dynamic";

/**
 * GET /api/rules/catches — the rules that really caught something in a run (LEGO W4): the last 30 minutes, newest first, each with the rule, the plain message the run shows and the time;
 * and how many each rule caught today. Read only. In the demo nothing is real, so the answer is empty and says no count (the screen shows «—»).
 */
export async function GET() {
  try {
    await requireCapability("work.view");
    const now = new Date();
    const body = isDemo(process.env) ? { ok: true as const, now: now.toISOString(), catches: [] } : await loadRuleCatches(now);
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
