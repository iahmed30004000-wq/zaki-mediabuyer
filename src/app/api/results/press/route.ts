import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { pressCardButton } from "@/server/result-buttons";

export const dynamic = "force-dynamic";

const Press = z.object({ cardId: z.string().trim().min(1).max(60), button: z.string().trim().min(1).max(60) }).strict();

/** POST /api/results/press — a signed-in person presses one of the buttons a card offers. The effect is the button's own, one of five fixed in code; it never spends, launches or publishes on Meta. The demo writes nothing. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("tasks.manage");
    const body = Press.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "الطلب مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await pressCardButton(body.data.cardId, body.data.button, { type: "user", id: caller.id }, caller.role);
    if (!r.ok) throw new HttpError(400, r.sentence);
    return NextResponse.json({ ok: true, did: r.did, href: r.href });
  } catch (e) {
    return errorResponse(e);
  }
}
