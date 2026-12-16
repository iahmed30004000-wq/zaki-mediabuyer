import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { planVideoVerdicts } from "@/server/video-verdict-plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let runningSince = 0;
/** A run that never came back (a hung read) frees the door after this long. */
const STALE_MS = 90_000;
/** The most groups one answer carries (the screen says so when there are more). */
const MAX_GROUPS = 150;
/** … and the most videos shown for one group */
const MAX_VIDEOS = 60;

/**
 * POST /api/videos/verdict/try — «جرّب على بياناتي»: what the owner's video rules say about every video of every ad group (running, and stopped in the last month), from the real numbers.
 * Owner only, on demand, reads only: it proposes nothing, stops nothing, writes nothing, tells no one.
 */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    if (runningSince && Date.now() - runningSince < STALE_MS) throw new HttpError(429, "التجربة شغّالة هلق، استنى شوي");
    runningSince = Date.now();
    try {
      const plan = await planVideoVerdicts(new Date());
      const counts = { success: 0, wronged: 0, failed: 0, none: 0, stop: 0, stopHeld: 0 };
      for (const g of plan.groups) {
        for (const v of g.videos) {
          counts[v.verdict ?? "none"]++;
          if (v.stop) counts.stop++;
          if (v.stopHeld) counts.stopHeld++;
        }
      }
      // what needs a look first: groups with a stop to carry out, then the rest
      const groups = [...plan.groups]
        .sort((a, b) => b.videos.filter((v) => v.stop).length - a.videos.filter((v) => v.stop).length || (a.adSetId < b.adSetId ? -1 : 1))
        .slice(0, MAX_GROUPS)
        // what needs a look first inside a group too: the stops, the held stops, then the verdicts, the rest last
        .map((g) => {
          const rank = (v: (typeof g.videos)[number]) => (v.stop ? 0 : v.stopHeld ? 1 : v.verdict ? 2 : 3);
          const sorted = [...g.videos].sort((a, b) => rank(a) - rank(b) || (a.video < b.video ? -1 : 1));
          return { ...g, videos: sorted.slice(0, MAX_VIDEOS), videosCut: Math.max(0, sorted.length - MAX_VIDEOS) };
        });
      return NextResponse.json({ ok: true, gate: plan.gate, stale: plan.stale, capped: plan.capped || plan.groups.length > MAX_GROUPS, total: plan.groups.length, counts, groups });
    } finally {
      runningSince = 0;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
