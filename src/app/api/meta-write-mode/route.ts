import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { saveWriteMode, writeModeView } from "@/server/write-mode";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const Body = z.object({ mode: z.enum(["dry_run", "live"]), testedOnTestAccount: z.boolean().optional() });

/** GET /api/meta-write-mode — the owner's «تجريبي / حقيقي» switch: the mode, who confirmed it and when, and whether a Meta key exists. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(await writeModeView(), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/meta-write-mode {mode, testedOnTestAccount?} — flip it. Back to «تجريبي» always works; «حقيقي» needs `testedOnTestAccount: true` and a Meta key. Never calls Meta. Owner only. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار تجريبي أو حقيقي");
    return NextResponse.json(await saveWriteMode(parsed.data, caller.id), { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
