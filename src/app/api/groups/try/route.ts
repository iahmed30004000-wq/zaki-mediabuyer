import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { planGroups } from "@/server/group-plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let runningSince = 0;
/** A run that never came back (a hung read) frees the door after this long. */
const STALE_MS = 90_000;
const ORDER: Record<string, number> = { stop_replace: 0, revert: 1, raise: 2, hold: 3, wait: 4 };
/** The most rows one answer carries (the screen shows the first part and says so). */
const MAX_ROWS = 300;

/** POST /api/groups/try — «جرّب على بياناتي»: what the group rules would say about each live ad group, from the real numbers. Owner only, on demand, reads only: it proposes nothing, writes nothing, tells no one. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    if (runningSince && Date.now() - runningSince < STALE_MS) throw new HttpError(429, "التجربة شغّالة هلق، استنى شوي");
    runningSince = Date.now();
    try {
      const plan = await planGroups(new Date());
      const counts: Record<string, number> = {};
      for (const r of plan.rows) counts[r.decision.action] = (counts[r.decision.action] ?? 0) + 1;
      // what needs a look first: stops, then going back, then raises; only what the screen reads is sent
      const rows = [...plan.rows].sort((a, b) => (ORDER[a.decision.action] ?? 9) - (ORDER[b.decision.action] ?? 9) || (a.adSetId < b.adSetId ? -1 : 1)).slice(0, MAX_ROWS).map((r) => ({ adSetId: r.adSetId, name: r.name, country: r.country, productCode: r.productCode, decision: r.decision }));
      return NextResponse.json({ ok: true, gate: plan.gate, off: plan.off, held: plan.held.slice(0, 50), heldMore: Math.max(0, plan.held.length - 50), total: plan.rows.length, counts, rows });
    } finally {
      runningSince = 0;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
