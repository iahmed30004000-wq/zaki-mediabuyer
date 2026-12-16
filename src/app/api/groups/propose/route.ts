import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { runGroups } from "@/jobs/group-run";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let runningSince = 0;
/** A run that never came back (a hung read) frees the door after this long. */
const STALE_MS = 75_000;

/**
 * POST /api/groups/propose — «اقترح التغييرات»: what the group rules say about each live ad group becomes proposals through the change service (a raise for the owner's approval by his level, a budget back, a stop as a request to him).
 * Owner only, on the owner's press only (never by the clock), one at a time, one proposal per ad group per day. Nothing is created on Meta here and nothing runs without the change service's own guards.
 */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    if (runningSince && Date.now() - runningSince < STALE_MS) throw new HttpError(429, "الاقتراح شغّال هلق، استنى شوي");
    runningSince = Date.now();
    try {
      const r = await runGroups(new Date());
      await audit({ type: "user", id: caller.id }, "groups.propose", undefined, { after: { judged: r.judged, raised: r.raised, waiting: r.waiting, reverted: r.reverted, stopRequests: r.stopRequests, skipped: r.skipped, left: r.left, replaced: r.replaced, replacedTrial: r.replacedTrial } }).catch((e) => console.error("audit failed:", e instanceof Error ? e.message : e));
      return NextResponse.json({ ok: true, ...r });
    } finally {
      runningSince = 0;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
