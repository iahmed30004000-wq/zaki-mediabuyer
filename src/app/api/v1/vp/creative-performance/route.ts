import { NextResponse } from "next/server";
import { assertSafe } from "@/core/command-snapshot";
import { makeLimiter } from "@/core/rate-limit";
import { parseWindow } from "@/core/studio-contract";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { loadCreativePerformance } from "@/server/creative-performance";

export const dynamic = "force-dynamic";

const limit = makeLimiter(30, 60_000);
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/vp/creative-performance?since=YYYY-MM-DD&until=YYYY-MM-DD — one row per ad per day for EVERY ad (not only the ones a studio script is tied to), the numbers of the page «الإعلانات»,
 * plus the break-even of each product and the owner's judging settings. Token scope `vp:read`, at most 31 days (the studio door's window). Read only; totals only, no customer field; the answer
 * is checked before it leaves (`assertSafe`, as the Command door does). Contract: docs/CREATIVE_PERFORMANCE_CONTRACT_AR.md. The old door `/api/v1/vp/performance` is untouched.
 */
export async function GET(req: Request) {
  try {
    const token = await requireToken(req, "vp:read");
    const rl = limit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterS) } });
    const q = new URL(req.url).searchParams;
    const w = parseWindow(q.get("since"), q.get("until"));
    if (typeof w === "string") throw new ContractError(400, "invalid_range", w);
    const since = w.from.toISOString().slice(0, 10);
    const until = w.to.toISOString().slice(0, 10);
    const body = { system: "mediabuyer", version: "v1", since, until, generated_at: new Date().toISOString(), ...(await loadCreativePerformance(since, until)) };
    assertSafe(body);
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (e) {
    return contractResponse(e);
  }
}
