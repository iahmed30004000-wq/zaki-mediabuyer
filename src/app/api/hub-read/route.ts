import { NextResponse } from "next/server";
import { z } from "zod";
import { HUB_SCOPES, hubReadOf } from "@/core/hub-read";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { appOrigin } from "@/server/env";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/hub-read — the switch of the doors for other systems, their tokens (never the secret part) and the addresses to give. Owner only (H4, D265). */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const tokens = await db.apiToken.findMany({ where: { scopes: { hasSome: [...HUB_SCOPES] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, scopes: true, prefix: true, lastUsedAt: true, revokedAt: true, expiresAt: true, createdAt: true } });
    const o = appOrigin();
    const now = Date.now();
    return NextResponse.json({ ...hubReadOf(await getSetting("hub.read")), tokens: tokens.map((t) => ({ ...t, live: !t.revokedAt && (!t.expiresAt || t.expiresAt.getTime() > now) })), urls: { videos: `${o}/api/v1/hub/videos`, results: `${o}/api/v1/hub/test-results`, bank: `${o}/api/v1/hub/bank` } });
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ on: z.boolean() }).strict();

/** PUT /api/hub-read — the owner switches the doors on or off. Off = every door answers «مطفي». Nothing is written in the demo. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Body.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الطلب مش مفهوم");
    await setSetting("hub.read", { on: b.data.on }, caller.id);
    return NextResponse.json({ ok: true, on: b.data.on });
  } catch (e) {
    return errorResponse(e);
  }
}
