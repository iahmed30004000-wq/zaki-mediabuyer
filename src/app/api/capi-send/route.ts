import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { capiSendView, saveCapiSend } from "@/server/capi-switch";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const Body = z.object({ on: z.boolean(), understood: z.boolean().optional() });

/** GET /api/capi-send — the owner's «إرسال أحداث الشراء لميتا» switch: on or off, where that comes from, who confirmed it and when, and whether a Meta key and a dataset exist. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(await capiSendView(), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/capi-send {on, understood?} — flip it. «مطفي» always works; «شغّال» needs `understood: true`, a Meta key and a dataset. Never calls Meta. Owner only. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار شغّال أو مطفي");
    return NextResponse.json(await saveCapiSend(parsed.data, caller.id), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
