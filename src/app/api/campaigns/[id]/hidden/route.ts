import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { CAMPAIGN_ID } from "@/core/not-ours";
import { setCampaignHidden } from "@/server/not-ours";

export const dynamic = "force-dynamic";
const Body = z.object({ hidden: z.boolean() }).strict();

/** POST /api/campaigns/<metaId>/hidden {hidden} — the owner says a campaign is not his (its spend leaves his numbers and the ads page) or puts it back. Owner only, logged. Nothing in Meta changes. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const { id } = await ctx.params;
    if (!CAMPAIGN_ID.test(id)) throw new HttpError(400, "رقم الحملة مش صحيح");
    if (caller.demo) return NextResponse.json({ ok: true, demo: true, hidden: [] });
    const hidden = await setCampaignHidden({ metaId: id, hidden: parsed.data.hidden, userId: caller.id });
    return NextResponse.json({ ok: true, hidden }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
