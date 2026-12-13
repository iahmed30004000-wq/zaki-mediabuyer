import { NextResponse } from "next/server";
import { z } from "zod";
import { summaryBookOf } from "@/core/summary-source";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/summaries/book — the lists a task picks its published summary and its source from (v7 · step 4-C, D249). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(summaryBookOf(await getSetting("summaries.book")));
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ names: z.array(z.string().trim().min(1).max(60)).max(40), sources: z.array(z.string().trim().min(1).max(60)).max(40) }).strict();

/** PUT /api/summaries/book `{ names, sources }` — the owner writes the two lists (duplicates and blanks dropped). Owner only. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "القوائم مش مضبوطة");
    const next = summaryBookOf(b.data);
    await setSetting("summaries.book", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
