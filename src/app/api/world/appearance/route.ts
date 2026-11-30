import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { saveAppearance } from "@/server/world-appearance";
import { migrateWorldFilesOnce } from "@/server/world-upload";

export const dynamic = "force-dynamic";

/** PATCH /api/world/appearance — saves `Actor.avatarUrl`, `Actor.logoUrl` or `SystemRow.logoUrl` (body `WorldAppearanceInput`). The owner's only; the address must be one of the site's own pictures. */
export async function PATCH(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (caller.demo) throw new HttpError(403, "بلا تسجيل دخول ما بيتغيّر شي");
    migrateWorldFilesOnce();
    const out = await saveAppearance(await req.json().catch(() => null), caller.id);
    if (!out.ok) throw new HttpError(out.status, out.error);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
