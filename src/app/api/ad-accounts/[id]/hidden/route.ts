import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setAccountHidden } from "@/server/hidden-accounts";

export const dynamic = "force-dynamic";
const Body = z.object({ hidden: z.boolean() }).strict();

/** POST /api/ad-accounts/<metaId>/hidden {hidden} — the owner takes an ad account off the ads page (or puts it back). Owner only, logged. It only hides: nothing in Meta changes and the account is still read and kept safe. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const { id } = await ctx.params;
    const hidden = await setAccountHidden({ metaId: id, hidden: parsed.data.hidden, userId: caller.id });
    return NextResponse.json({ ok: true, hidden }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
