import { NextResponse } from "next/server";
import { assertSafe } from "@/core/command-snapshot";
import { RATE_PER_MIN, parseVideoQuery, videoPage } from "@/core/hub-read";
import { makeLimiter } from "@/core/rate-limit";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { hubReadOn, loadVideoRows } from "@/server/hub-read";

export const dynamic = "force-dynamic";

const limit = makeLimiter(RATE_PER_MIN, 60_000);
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/hub/videos — the bank of videos for another system (H4, D265; contract docs/HUB_READ_CONTRACT_AR.md §3). Bearer token the owner makes
 * for THAT system (scope `hub:read:videos`, header only, never the link). Read only. Six fields a row, nothing else; off until the owner switches the hub on.
 */
export async function GET(req: Request) {
  try {
    const token = await requireToken(req, "hub:read:videos");
    const rl = limit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterS) } });
    if (!(await hubReadOn())) throw new ContractError(404, "hub_off", "باب القراءة مطفي عند الميديا باير");
    const q = parseVideoQuery(new URL(req.url).searchParams);
    if (typeof q === "string") throw new ContractError(400, "invalid_query", q);
    const page = videoPage(q, await loadVideoRows(q), new Date());
    assertSafe(page);
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (e) {
    const r = contractResponse(e);
    r.headers.set("Cache-Control", "no-store");
    return r;
  }
}
