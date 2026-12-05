import { NextResponse } from "next/server";
import type { WorldAnswer } from "@/core/world";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadOfficeWithRows } from "@/server/office";
import { loadWorldSnapshot } from "@/server/world-snapshot";

export const dynamic = "force-dynamic";

/** GET /api/world — the world as the site sees it right now: the rooms, where each desk works, and the real events (outage · fix · packet). The page asks every 5 s (it also carries the office view of the same moment: the desk cards and the map never disagree). Anybody who may look at the tasks (`work.view`); no customer data, no keys. Owned by Phase 0. */
export async function GET() {
  try {
    await requireCapability("work.view");
    const now = new Date();
    const { view: office, rows } = await loadOfficeWithRows(now);
    const body: WorldAnswer = { ok: true, world: await loadWorldSnapshot(now, office, rows), office };
    return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
