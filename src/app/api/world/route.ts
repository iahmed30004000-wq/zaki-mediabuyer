import { NextResponse } from "next/server";
import type { WorldAnswer } from "@/core/world";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadWorldSnapshot } from "@/server/world-snapshot";

export const dynamic = "force-dynamic";

/** GET /api/world — the world as the site sees it right now: the rooms, where each desk works, and the real events (outage · fix · packet). The page asks every 3 s. Anybody who may look at the tasks (`work.view`); no customer data, no keys. Owned by Phase 0. */
export async function GET() {
  try {
    await requireCapability("work.view");
    const body: WorldAnswer = { ok: true, world: await loadWorldSnapshot() };
    return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
