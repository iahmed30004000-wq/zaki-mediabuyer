import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { DeskOrderRefused, setDeskOrder } from "@/server/office";

export const dynamic = "force-dynamic";

const Body = z.object({ order: z.array(z.string().regex(/^[a-z][a-z0-9_-]{1,31}$/)).min(1).max(500) }).strict();

/** POST /api/team/desk-order { order: [keys] } — the owner puts the desks in his order (the agents are picked for a piece by this order). Only the owner; the demo changes nothing. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "ترتيب المكاتب مش مفهوم");
    try {
      return NextResponse.json({ ok: true, ...(await setDeskOrder(parsed.data.order, { type: "user", id: caller.id })) });
    } catch (e) {
      if (e instanceof DeskOrderRefused) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
