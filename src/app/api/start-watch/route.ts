import { NextResponse } from "next/server";
import { z } from "zod";
import { MINUTES_RANGE, startWatchOf } from "@/core/start-watch";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/start-watch — N (minutes, empty = the guard is off) and the order of the doers (v7 · H2, D262). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(startWatchOf(await getSetting("hub.start_watch")));
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z
  .object({
    minutes: z.number().int().min(MINUTES_RANGE.min).max(MINUTES_RANGE.max).nullable(),
    order: z.array(z.string().trim().regex(/^[a-z][a-z0-9_-]{1,30}$/)).max(10),
  })
  .strict();

/** PUT /api/start-watch — the owner types N (or empties it = off) and the order. Owner only; nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, `الدقائق من ${MINUTES_RANGE.min} لـ${MINUTES_RANGE.max} (أو فضّي الخانة)، والترتيب أسماء إنجليزي بفواصل`);
    const next = startWatchOf(b.data);
    await setSetting("hub.start_watch", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
