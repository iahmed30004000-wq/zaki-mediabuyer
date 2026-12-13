import { NextResponse } from "next/server";
import { z } from "zod";
import { guardSettingsOf } from "@/core/guards";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/guards — the working hours and the limits of the two silent guards (v7 · step 5, D250). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(guardSettingsOf(await getSetting("guards.settings")));
  } catch (e) {
    return errorResponse(e);
  }
}

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Limit = (max: number) => z.number().finite().positive().max(max).nullable();
const Body = z
  .object({
    hours: z.object({ from: HHMM, until: HHMM }).strict().nullable(),
    messages: z.object({ maxSpendUsd: Limit(1_000_000), maxUnanswered: Limit(100_000), maxFirstReplyMin: Limit(100_000) }).strict(),
    pulls: z.object({ quietMin: z.number().int().positive().max(1_440).nullable() }).strict(),
  })
  .strict();

/** PUT /api/guards — the owner types the hours and the limits; an empty limit is «not typed» (that number is not judged). Owner only; nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الأرقام مش مضبوطة");
    if (b.data.hours && b.data.hours.from >= b.data.hours.until) throw new HttpError(400, "بداية الدوام لازم تكون قبل نهايته");
    const next = guardSettingsOf(b.data);
    await setSetting("guards.settings", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
