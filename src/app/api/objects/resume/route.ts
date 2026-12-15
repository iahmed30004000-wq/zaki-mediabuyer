import { NextResponse } from "next/server";
import { z } from "zod";
import { rollback } from "@/server/changes";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { isDemo } from "@/core/readiness";

const Body = z.object({ objectType: z.enum(["campaign", "adset", "ad"]), objectId: z.string().min(3) });

/**
 * POST /api/objects/resume — «شغّلها» after the owner stopped something the site had flagged (step 13): the last pause of that object is undone through the ordinary «رجوع».
 * Switching spend back on is a new decision, so it WAITS for approval on the site like any raise — nothing here runs by itself.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("ads.pause");
    if (isDemo(process.env)) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const last = await db.changeSet.findFirst({ where: { state: "executed", items: { some: { objectId: parsed.data.objectId, op: "pause" } } }, orderBy: { executedAt: "desc" }, select: { id: true } });
    if (!last) throw new HttpError(404, "ما لقيت وقف منفّذ لهالعنصر عشان أرجّعو");
    const cs = await rollback(last.id, caller);
    return NextResponse.json({ ok: true, id: cs.id, state: cs.state });
  } catch (e) {
    return errorResponse(e);
  }
}
