import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { normalizeRing } from "@/core/ring";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

const Body = z.object({ everyMin: z.number(), times: z.number(), tone: z.string(), vibrate: z.array(z.number()).max(20) }).strict();

/** GET /api/push/ring — the red ring's setting: minutes between rings, how many more times, the tone and the vibration. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ ring: normalizeRing(await getSetting("notify.ring")) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/push/ring `{ everyMin, times, tone, vibrate }` — saves it (checked: a number out of range is brought into range). Owner only. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "في رقم غلط بإعدادات الرنين");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, ring: normalizeRing(parsed.data) });
    const ring = normalizeRing(parsed.data);
    await setSetting("notify.ring", ring, caller.id);
    return NextResponse.json({ ok: true, ring });
  } catch (e) {
    return errorResponse(e);
  }
}
