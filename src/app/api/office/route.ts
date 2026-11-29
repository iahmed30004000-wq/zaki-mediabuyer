import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadOffice } from "@/server/office";

export const dynamic = "force-dynamic";

/** GET /api/office — the office as the site sees it right now (who is working, who waits, who is cut off). Anybody who may look at the tasks (`work.view`); it carries no customer data and no keys. */
export async function GET() {
  try {
    await requireCapability("work.view");
    return NextResponse.json(await loadOffice(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
