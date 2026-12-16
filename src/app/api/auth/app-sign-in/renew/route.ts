import { NextResponse } from "next/server";
import { makeLimiter } from "@/core/rate-limit";
import { currentCaller, errorResponse, HttpError, startSession } from "@/server/auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/** the program renews at start and every 12 hours: a handful an hour is plenty, anything more is a loop */
const limit = makeLimiter(10, 60 * 60_000);

/**
 * POST: the desktop program is in use — its long session is pushed forward and its cookie re-issued. Only a program's cookie is renewed (a browser's is not):
 * a device ended from «الأجهزة» (or a person signed out everywhere) is already refused by `currentCaller` before this line, so it is never revived.
 */
export async function POST() {
  try {
    const me = await currentCaller();
    if (!me || me.demo) throw new HttpError(401, "لازم تسجّل دخول");
    if (!me.deviceId) return NextResponse.json({ ok: true, renewed: false }, { headers: { "cache-control": "no-store" } });
    const rl = limit(me.deviceId);
    if (!rl.ok) return NextResponse.json({ ok: true, renewed: false }, { headers: { "cache-control": "no-store" } });
    const user = await db.user.findUnique({ where: { id: me.id }, select: { id: true, role: true, sessionVer: true, active: true } });
    if (!user || !user.active) throw new HttpError(401, "لازم تسجّل دخول");
    await startSession(user, { device: me.deviceId });
    return NextResponse.json({ ok: true, renewed: true }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
