import { NextResponse } from "next/server";
import { z } from "zod";
import { makeLimiter } from "@/core/rate-limit";
import { deniedUrl, readAppSignInAsk } from "@/lib/app-sign-in";
import { audit } from "@/server/audit";
import { approveAppSignIn } from "@/server/app-sign-in";
import { HttpError, errorResponse, requireSignedIn } from "@/server/auth";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

const limit = makeLimiter(10, 60_000);
const Body = z.object({
  challenge: z.string().max(100),
  redirect: z.string().max(100),
  state: z.string().max(200),
  client: z.string().max(30),
  /** false: the person said no — the browser is sent back to the program with `access_denied`, nothing is minted */
  allow: z.boolean().default(true),
});

/** POST: the signed-in person pressed «افتح البرنامج» (or «لا، مش أنا»). Answers where the browser goes next: the program's own loopback address. */
export async function POST(req: Request) {
  try {
    const me = await requireSignedIn();
    if (me.demo) throw new HttpError(400, "الموقع بلا تسجيل دخول، فما في شي نربطو");
    // only a person in a browser may open a door for a program: a program's own cookie (stolen, say) must not make a new device that outlives its own «سحب»
    if (me.deviceId) throw new HttpError(403, "افتح الصفحة من المتصفح مش من البرنامج");
    const rl = limit(me.id);
    if (!rl.ok) throw new HttpError(429, `كتير محاولات — جرّب بعد ${rl.retryAfterS} ثانية`);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "الطلب مش مكتمل");
    const ask = readAppSignInAsk(parsed.data);
    if (!ask) throw new HttpError(400, "الطلب مش مكتمل أو مش جاي من البرنامج");
    const no = { headers: { "cache-control": "no-store" } };
    if (!parsed.data.allow) return NextResponse.json({ redirectTo: deniedUrl(ask.redirect, ask.state) }, no);
    const user = await db.user.findUnique({ where: { id: me.id }, select: { sessionVer: true, active: true } });
    if (!user?.active) throw new HttpError(401, "لازم تسجّل دخول");
    const { redirectTo } = await approveAppSignIn(me.id, user.sessionVer, ask);
    await audit({ type: "user", id: me.id }, "auth.app_sign_in_approved", { type: "user", id: me.id }, { after: { client: ask.client } });
    return NextResponse.json({ redirectTo }, no);
  } catch (e) {
    return errorResponse(e);
  }
}
