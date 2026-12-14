import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadTeamCard } from "@/server/team-card";

export const dynamic = "force-dynamic";

/**
 * GET /api/team-numbers?p=0|1|7|30 — the home card's team for the chosen days (step 10-C): the same data the page drew first, so a change of day redraws the card alone and does not load the office again. For a role that may see the operations (`ops.view`); names only for
 * `ops.people`, the rest get the team's one row. Counts only: no customer data.
 */
export async function GET(req: Request) {
  try {
    const me = await requireCapability("ops.view");
    const q = new URL(req.url).searchParams;
    return NextResponse.json(await loadTeamCard({ p: q.get("p"), from: q.get("from"), to: q.get("to") }, me.role), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
