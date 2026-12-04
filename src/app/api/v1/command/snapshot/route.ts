import { NextResponse } from "next/server";
import { COMMAND_SCOPE, assertSafe, parseRange } from "@/core/command-snapshot";
import { makeLimiter } from "@/core/rate-limit";
import { ContractError, contractResponse, requireToken } from "@/server/api-token";
import { loadSnapshot } from "@/server/command-snapshot";

export const dynamic = "force-dynamic";

const limit = makeLimiter(60, 60_000);
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET /api/v1/command/snapshot?from=YYYY-MM-DD&to=YYYY-MM-DD — one read-only picture for «Zaki Command» (مركز القيادة).
 * Bearer token the owner makes (and stops) in «الإعدادات ← الربط ← مركز القيادة», scope `command.read`; no cookie is ever read.
 * It reads and never writes. The answer holds no ad token and no customer data: it is checked before it leaves (`assertSafe`).
 */
export async function GET(req: Request) {
  try {
    const token = await requireToken(req, COMMAND_SCOPE);
    const rl = limit(token.id);
    if (!rl.ok) return NextResponse.json({ code: "rate_limited", message: `كتير نداءات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterS) } });
    const q = new URL(req.url).searchParams;
    const range = parseRange(q.get("from"), q.get("to"));
    if (typeof range === "string") throw new ContractError(400, "invalid_range", range);
    const snapshot = await loadSnapshot(range);
    assertSafe(snapshot);
    return NextResponse.json(snapshot, { headers: NO_STORE });
  } catch (e) {
    return contractResponse(e);
  }
}
