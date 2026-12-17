import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { OWNER_CAMPAIGN_ID, OWNER_PRODUCT_CODE } from "@/core/owner-product";
import { setCampaignProduct } from "@/server/owner-product";

export const dynamic = "force-dynamic";
const Body = z.strictObject({ productCode: z.union([z.string().regex(OWNER_PRODUCT_CODE, "رمز المنتج مش صحيح"), z.null()]) });

/** POST /api/campaigns/<metaId>/product {productCode|null} — the owner says which product a campaign is (or takes his word back). Owner only, logged. Only the site's own copy changes; nothing is written to Meta. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "طلب غير مفهوم");
    const { id } = await ctx.params;
    if (!OWNER_CAMPAIGN_ID.test(id)) throw new HttpError(400, "رقم الحملة مش صحيح");
    if (caller.demo) return NextResponse.json({ ok: true, demo: true });
    const out = await setCampaignProduct({ metaId: id, productCode: parsed.data.productCode, userId: caller.id });
    return NextResponse.json({ ok: true, ...out }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
