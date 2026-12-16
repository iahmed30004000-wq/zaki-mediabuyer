import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { planGroups } from "@/server/group-plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let running = false;
/** The most rows one answer carries (the screen shows the first part and says so). */
const MAX_ROWS = 300;

/** POST /api/groups/try — «جرّب على بياناتي»: what the group rules would say about each live ad group, from the real numbers. Owner only, on demand, reads only: it proposes nothing, writes nothing, tells no one. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    if (running) throw new HttpError(429, "التجربة شغّالة هلق، استنى شوي");
    running = true;
    try {
      const plan = await planGroups(new Date());
      return NextResponse.json({ ok: true, gate: plan.gate, off: plan.off, held: plan.held.slice(0, 50), heldMore: Math.max(0, plan.held.length - 50), total: plan.rows.length, rows: plan.rows.slice(0, MAX_ROWS) });
    } finally {
      running = false;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
