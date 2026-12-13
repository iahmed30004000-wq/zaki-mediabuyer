import { NextResponse } from "next/server";
import { z } from "zod";
import { productionSettingsOf } from "@/core/site-cards";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/cards/production — the task that carries the production card and the low-bank limit (v7 · step 6, D251). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const tasks = await db.workflow.findMany({ where: { enabled: true, archivedAt: null, mergedInto: null, finishedAt: null }, select: { key: true, name: true }, orderBy: { name: "asc" }, take: 300 });
    return NextResponse.json({ ...productionSettingsOf(await getSetting("cards.production")), tasks });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ taskKey: z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,120}$/).nullable(), lowLimit: z.number().int().positive().max(100_000).nullable() }).strict();

/** PUT /api/cards/production — the owner names the task (it must exist) and types the limit; both may be empty. Owner only; nothing is written in the demo. This door never creates a task. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الاختيار مش مضبوط");
    if (b.data.taskKey !== null && !(await db.workflow.findUnique({ where: { key: b.data.taskKey }, select: { key: true } }))) throw new HttpError(400, "هاي المهمة مش موجودة");
    const next = productionSettingsOf(b.data);
    await setSetting("cards.production", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
