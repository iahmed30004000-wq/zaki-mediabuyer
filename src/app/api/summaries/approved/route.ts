import { NextResponse } from "next/server";
import { z } from "zod";
import { approvedOf, summaryBookOf } from "@/core/summary-source";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

const Body = z.object({ summary: z.string().trim().min(1).max(60), source: z.string().trim().min(1).max(60).nullable() }).strict();

/**
 * PUT /api/summaries/approved `{ summary, source }` — the owner names THE one source of a published summary (v7 · step 4-C, D249); `source: null` takes the naming off (the flag comes back if the tasks still disagree).
 * Owner only. An agent that pushes its task sheet cannot reach this door.
 */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "اختيار مش مضبوط");
    const book = summaryBookOf(await getSetting("summaries.book"));
    if (!book.names.includes(b.data.summary)) throw new HttpError(400, "هاد الملخص مش من القائمة");
    if (b.data.source !== null && !book.sources.includes(b.data.source)) throw new HttpError(400, "هاد المصدر مش من القائمة");
    const next = approvedOf(await getSetting("summaries.approved"));
    if (b.data.source === null) delete next[b.data.summary];
    else next[b.data.summary] = b.data.source;
    await setSetting("summaries.approved", next, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
