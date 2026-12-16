import { NextResponse } from "next/server";
import { assertSafe } from "@/core/command-snapshot";
import { bankPage } from "@/core/hub-read";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { hubLimit, hubReadOn, loadBankProgress, refuseHttp } from "@/server/hub-read";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/hub/bank — the bars of the video bank for another system (B8; contract docs/HUB_READ_CONTRACT_AR.md §5): per product and country, the slots, what fills them and how many videos are in each state.
 * Bearer token the owner makes for THAT system (scope `hub:read:bank`, header only, never the link). Read only, counts only (no video, no name, no Drive id), off until the owner switches the hub on.
 */
export async function GET(req: Request) {
  try {
    refuseHttp(req);
    const token = await requireToken(req, "hub:read:bank");
    const rl = hubLimit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterS) } });
    if (!(await hubReadOn())) throw new ContractError(404, "hub_off", "باب القراءة مطفي عند الميديا باير");
    const now = new Date();
    const page = bankPage(await loadBankProgress(now), now);
    assertSafe(page);
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (e) {
    const r = contractResponse(e);
    r.headers.set("Cache-Control", "no-store");
    return r;
  }
}
