import { NextResponse } from "next/server";
import { z } from "zod";
import { makeLimiter } from "@/core/rate-limit";
import { isLoopbackRedirect } from "@/lib/app-sign-in";
import { audit } from "@/server/audit";
import { exchangeAppSignIn, openAppDevice } from "@/server/app-sign-in";
import { errorResponse, startSession } from "@/server/auth";
import { db } from "@/server/db";
import { clientIp } from "@/server/oauth-http";

export const dynamic = "force-dynamic";

/** A stranger guessing codes is stopped by the address; a real program asks once per sign-in. */
const limit = makeLimiter(20, 10 * 60_000);
const Body = z.object({ code: z.string().max(100), verifier: z.string().max(200), redirect: z.string().max(100) });
const refuse = () => NextResponse.json({ error: "الرمز مش صالح أو انتهى — جرّب «ادخل من المتصفح» من جديد" }, { status: 401, headers: { "cache-control": "no-store" } });

/**
 * POST: the desktop program shows the one-time code, its verifier and the address it listened on, and gets its session cookie (the same cookie a password sign-in gives,
 * but a long one that carries its device's id) — a new line in «الأجهزة» that the person can end. Every refusal is the same 401: nothing says which part was wrong.
 */
export async function POST(req: Request) {
  try {
    const rl = limit(clientIp(req));
    if (!rl.ok) return NextResponse.json({ error: `كتير محاولات — جرّب بعد ${rl.retryAfterS} ثانية` }, { status: 429 });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !isLoopbackRedirect(parsed.data.redirect)) return refuse();
    const got = await exchangeAppSignIn(parsed.data);
    if (!got) return refuse();
    const user = await db.user.findUnique({ where: { id: got.userId }, select: { id: true, role: true, sessionVer: true, active: true } });
    // the same rules as a cookie: the person's session version must still be the one the code was approved under, and the account must be active
    if (!user || !user.active || user.sessionVer !== got.sessionVer) return refuse();
    const device = await openAppDevice(user.id, got.client);
    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await startSession(user, { device });
    await audit({ type: "user", id: user.id }, "auth.app_sign_in", { type: "app_device", id: device }, { after: { client: got.client } });
    return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
