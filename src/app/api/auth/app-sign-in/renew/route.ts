import { NextResponse } from "next/server";
import { currentCaller, errorResponse, HttpError, startSession } from "@/server/auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * POST: the desktop program is in use — its long session is pushed forward and its cookie re-issued. Only a program's cookie is renewed (a browser's is not):
 * a device ended from «الأجهزة» (or a person signed out everywhere) is already refused by `currentCaller` before this line, so it is never revived.
 */
export async function POST() {
  try {
    const me = await currentCaller();
    if (!me || me.demo) throw new HttpError(401, "لازم تسجّل دخول");
    if (!me.deviceId) return NextResponse.json({ ok: true, renewed: false }, { headers: { "cache-control": "no-store" } });
    const user = await db.user.findUnique({ where: { id: me.id } });
    if (!user || !user.active) throw new HttpError(401, "لازم تسجّل دخول");
    await startSession(user, { device: me.deviceId });
    return NextResponse.json({ ok: true, renewed: true }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
