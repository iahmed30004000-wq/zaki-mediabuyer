import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setAccountPermission } from "@/server/account-permission";
import { refreshWriteMode, saveWriteMode } from "@/server/write-mode";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const Body = z.object({ permission: z.enum(["read", "write"]), confirmed: z.boolean(), openRealWriting: z.boolean().optional() });

/**
 * POST /api/ad-accounts/<metaId>/permission {permission: "read" | "write", confirmed: true, openRealWriting?} — the owner sets one ad account's permission («قراءة» / «قراءة وكتابة»).
 * Owner only, needs the confirmation, logged. Making an account writable while real writing is still on trial needs `openRealWriting: true` (the same confirmation opens it for the site, saved with who and when). Never calls Meta.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار قراءة أو قراءة وكتابة وأكّد");
    const { id } = await ctx.params;
    const view = await setAccountPermission(
      { metaId: id, permission: parsed.data.permission, userId: caller.id, confirmed: parsed.data.confirmed, openRealWriting: parsed.data.openRealWriting },
      { siteIsLive: async () => (await refreshWriteMode()).mode === "live", openSwitch: (userId) => saveWriteMode({ mode: "live", confirmed: true }, userId) },
    );
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
