import { NextResponse } from "next/server";
import { RATE_PER_MIN } from "@/core/hub-read";
import { makeLimiter } from "@/core/rate-limit";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { hubReadOn } from "@/server/hub-read";

export const dynamic = "force-dynamic";

const limit = makeLimiter(RATE_PER_MIN, 60_000);

/**
 * GET /api/v1/hub/test-results — the second door of `hub-read.v1` (contract §4): a verdict per (video, country). The scope exists and the token can be made,
 * but the table that decides the verdict («جدول البنك») is not built yet, so this door says so (501) instead of answering empty or guessing.
 * It opens in the step that builds that table. Same checks as the first door, so a wrong or missing token still gets 401/403.
 */
export async function GET(req: Request) {
  try {
    const token = await requireToken(req, "hub:read:results");
    const rl = limit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(rl.retryAfterS) } });
    if (!(await hubReadOn())) throw new ContractError(404, "hub_off", "باب القراءة مطفي عند الميديا باير");
    throw new ContractError(501, "not_built", "باب نتائج التيست لسا ما انبنى عند الميديا باير");
  } catch (e) {
    const r = contractResponse(e);
    r.headers.set("Cache-Control", "no-store");
    return r;
  }
}
