import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

/** LANE W5-upload-api — PATCH /api/world/appearance: saves `Actor.avatarUrl`, `Actor.logoUrl` or `SystemRow.logoUrl` (body `WorldAppearanceInput`); owner only. STUB from Phase 0: not yet. */
export async function PATCH() {
  try {
    await requireCapability("owner_only");
  } catch (e) {
    return errorResponse(e);
  }
  return NextResponse.json({ ok: false, error: "حفظ الشكل لسا ما اشتغل" }, { status: 501 });
}
