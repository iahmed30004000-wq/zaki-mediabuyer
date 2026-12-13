import { NextResponse } from "next/server";
import { z } from "zod";
import { hubAgentsOf } from "@/core/hub-agents";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/hub-agents — is the owner's switch «كل وكيل بيشوف مهامو وقراراتو بس» on (v7 · H1, D261). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(hubAgentsOf(await getSetting("hub.agents")));
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ on: z.boolean() }).strict();

/** PUT /api/hub-agents — the owner switches it on or off. Owner only; nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الطلب مش مفهوم");
    // the moment it went on is remembered (the start watchdog judges from it); switching on again starts a new moment
    const was = hubAgentsOf(await getSetting("hub.agents"));
    const next = { on: b.data.on, since: b.data.on ? (was.on ? was.since : new Date().toISOString()) : null };
    await setSetting("hub.agents", next, caller.id);
    return NextResponse.json({ ok: true, ...next });
  } catch (e) {
    return errorResponse(e);
  }
}
