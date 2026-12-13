import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { PULL_DOERS, PULL_DOER_AR, pullSettingsOf } from "@/core/video-pull";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";
import { readWorkLog } from "@/server/work-log";
import { entryText } from "@/core/work-log";

export const dynamic = "force-dynamic";

/** GET /api/video-pull — the clock time of each doer's registration of ready videos (v7 · step 6, D260). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const log = (await readWorkLog()).slice(-9).reverse();
    return NextResponse.json({ ...pullSettingsOf(await getSetting("video.pull")), log: log.map((e) => ({ day: e.day, doer: e.doer, text: entryText(e, PULL_DOER_AR[e.doer]) })) });
  } catch (e) {
    return errorResponse(e);
  }
}

const Time = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
const Body = z.object({ times: z.object(Object.fromEntries(PULL_DOERS.map((d) => [d, Time.optional()])) as Record<(typeof PULL_DOERS)[number], z.ZodOptional<typeof Time>>).strict() }).strict();

/** PUT /api/video-pull — the owner types the three clock times (each may be empty = that doer registers nothing; the whole object is replaced, a doer left out is cleared). Owner only; nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الوقت لازم يكون بهالشكل 18:30، أو فضّي الخانة");
    const next = pullSettingsOf({ times: Object.fromEntries(Object.entries(b.data.times).filter(([, v]) => typeof v === "string")) });
    await setSetting("video.pull", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
