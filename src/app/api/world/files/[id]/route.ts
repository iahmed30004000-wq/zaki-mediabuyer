import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

/** LANE W5-upload-api — GET /api/world/files/<id>.png: serves an uploaded picture from the site's storage (long cache, nosniff). STUB from Phase 0: not found. */
export async function GET() {
  try {
    await requireCapability("work.view");
  } catch (e) {
    return errorResponse(e);
  }
  return new NextResponse(null, { status: 404 });
}
