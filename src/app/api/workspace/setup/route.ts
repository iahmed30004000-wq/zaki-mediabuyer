import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadSetup, saveSetup, SetupSave } from "@/server/workspace-setup";

export const dynamic = "force-dynamic";

/** GET /api/workspace/setup?board= — who is who and which column is which stage. Owner only. */
export async function GET(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في ربط");
    const board = new URL(req.url).searchParams.get("board");
    return NextResponse.json(await loadSetup(board && /^[A-Za-z0-9_-]{1,80}$/.test(board) ? board : null));
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/workspace/setup — save the matches. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = SetupSave.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الطلب مش مفهوم");
    await saveSetup(b.data, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
