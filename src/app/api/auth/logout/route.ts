import { NextResponse } from "next/server";
import { currentCaller, endSession } from "@/server/auth";
import { db } from "@/server/db";
import { endAllAppDevices } from "@/server/app-sign-in";

/**
 * Signing out ends the session on the server too (the person's session version moves) and empties what the browser kept (Clear-Site-Data), so nothing of the site stays on the device.
 */
export async function POST() {
  const me = await currentCaller().catch(() => null);
  // a program's cookie ends only its own device (D337); a browser's moves the person's session version, as it always did
  if (me && !me.demo && me.deviceId) await db.appDevice.updateMany({ where: { id: me.deviceId, userId: me.id, revokedAt: null }, data: { revokedAt: new Date() } }).catch(() => undefined);
  else if (me && !me.demo) {
    await db.user.update({ where: { id: me.id }, data: { sessionVer: { increment: 1 } } }).catch(() => undefined);
    // the version moved: every program of theirs is out too, and «الأجهزة» says so
    await endAllAppDevices(me.id);
  }
  await endSession();
  return NextResponse.json({ ok: true }, { headers: { "Clear-Site-Data": '"cache", "storage"' } });
}
