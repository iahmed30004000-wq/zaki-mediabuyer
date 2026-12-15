import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { SelfRunCapError, loadSelfRunCap, saveSelfRunCap } from "@/server/self-run-cap";

export const dynamic = "force-dynamic";

const Body = z.object({ cap: z.number() }).strict();

/** GET /api/assistant/self-run-cap — the owner's number (the safe start when none is saved). */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ cap: await loadSelfRunCap() });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/assistant/self-run-cap — the owner saves the number. Logged. It only decides when a planned job asks him first; it never runs anything. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اكتب رقم صحيح");
    try {
      return NextResponse.json({ ok: true, cap: await saveSelfRunCap(parsed.data.cap, caller.id) });
    } catch (e) {
      if (e instanceof SelfRunCapError) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
