import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { errorResponse, requireCapability } from "@/server/auth";
import { loadPlaces } from "@/server/places";

export const dynamic = "force-dynamic";

/** GET /api/places — the countries, the stores and the pages with their store. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    if (isDemo(process.env)) return NextResponse.json({ countries: DEFAULT_COUNTRIES, stores: [], pages: [] });
    return NextResponse.json(await loadPlaces(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
