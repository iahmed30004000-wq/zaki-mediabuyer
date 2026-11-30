import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

/** LANE W5-upload-api — POST /api/world/upload: one picture (multipart part `file`, PNG/WebP/JPEG ≤ 1 MB) into the site's own storage; answers `WorldUploadAnswer`. STUB from Phase 0: not yet. Owned paths: `src/app/api/world/{upload,appearance,files}/**`, `src/server/world-upload.ts`, `src/server/world-appearance.ts`, `src/lib/world-image.ts`, tests. */
export async function POST() {
  try {
    await requireCapability("owner_only");
  } catch (e) {
    return errorResponse(e);
  }
  return NextResponse.json({ ok: false, error: "رفع الصور لسا ما اشتغل" }, { status: 501 });
}
