import { NextResponse } from "next/server";
import { assertSafe } from "@/core/command-snapshot";
import { parseResultQuery, resultPage } from "@/core/hub-results";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { hubLimit, hubReadOn, readVideoVerdicts, refuseHttp } from "@/server/hub-read";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/hub/test-results — the second door of `hub-read.v1` (contract §4): a row for every (video, country) of the bank with the owner's rule's verdict. Each country comes only from its own sheet and its own ads;
 * a country whose sheet is not typed has no rows. Bearer token the owner makes for THAT system (scope `hub:read:results`), read only, off until the owner switches the hub on. It reads the stored copy the bank build wrote: no Google call, no per-video query.
 */
export async function GET(req: Request) {
  try {
    refuseHttp(req);
    const token = await requireToken(req, "hub:read:results");
    const rl = hubLimit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterS) } });
    if (!(await hubReadOn())) throw new ContractError(404, "hub_off", "باب القراءة مطفي عند الميديا باير");
    const q = parseResultQuery(new URL(req.url).searchParams);
    if (typeof q === "string") throw new ContractError(400, "invalid_query", q);
    const page = resultPage(q, await readVideoVerdicts(), new Date());
    assertSafe(page.items); // the rows only: the cursor is our own base64, never a field a customer could be in
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (e) {
    const r = contractResponse(e);
    r.headers.set("Cache-Control", "no-store");
    return r;
  }
}
