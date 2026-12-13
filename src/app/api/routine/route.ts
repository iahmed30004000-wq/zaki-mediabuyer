import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { clearCut, dispatchRoutine, routineStatus, setClock } from "@/server/routine";

export const dynamic = "force-dynamic";

/** GET /api/routine — «منفّذ Claude»: linked or not, the two switches, how many were sent, the last requests. Never the token. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json(await routineStatus());
  } catch (e) {
    return errorResponse(e);
  }
}

const Body = z.object({ agent: z.enum(["claude", "muse"]), on: z.boolean() }).strict();

/** PUT /api/routine — the owner switches «the site runs these tasks» on or off for one agent. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "الطلب مش مفهوم");
    const r = await setClock(body.data.agent, body.data.on, caller.id);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return errorResponse(e);
  }
}

const Retry = z.object({ action: z.literal("retry") }).strict();

/** POST /api/routine `{ action: "retry" }` — the owner says the refused connection is repaired: sending starts again and what waited goes out (v7 · step 3-A). */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    if (!Retry.safeParse(await req.json().catch(() => null)).success) throw new HttpError(400, "الطلب مش مفهوم");
    const cleared = await clearCut(caller.id);
    if (cleared) await dispatchRoutine().catch(() => undefined);
    return NextResponse.json({ ok: true, cleared });
  } catch (e) {
    return errorResponse(e);
  }
}
