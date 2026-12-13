import { NextResponse } from "next/server";
import { z } from "zod";
import { CAP_RANGE, FIX_WAYS } from "@/core/stuck-rule";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { saveStuckSetting, stuckStatus } from "@/server/stuck-rule";

export const dynamic = "force-dynamic";

/** GET /api/tasks/stuck-rule — «الخطوة الواقفة بتروح لـClaude» (v7 · step 3-B, D246): the owner's choice, and today's count (what it would have opened while it is off, or did). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(await stuckStatus());
  } catch (e) {
    return errorResponse(e);
  }
}

const Save = z
  .object({
    on: z.boolean().optional(),
    cap: z.number().int().min(CAP_RANGE.min).max(CAP_RANGE.max).nullable().optional(),
    fix: z.enum(FIX_WAYS).nullable().optional(),
  })
  .strict();

/** PUT /api/tasks/stuck-rule — the switch, his daily number and how far a fix goes. It acts only with all three (it counts until then). */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, `الرقم من ${CAP_RANGE.min} لـ${CAP_RANGE.max}، والتصليح واحد من الخيارين`);
    await saveStuckSetting(b.data, caller.id);
    return NextResponse.json({ ok: true, ...(await stuckStatus()) });
  } catch (e) {
    return errorResponse(e);
  }
}
