import { NextResponse } from "next/server";
import { z } from "zod";
import { normalizeKinds } from "@/core/campaign-kind";
import { isDemo } from "@/core/readiness";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { db } from "@/server/db";
import { forget } from "@/server/memo";
import { mutateSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

const Body = z.object({ campaign: z.string().trim().min(1).max(60), kind: z.enum(["sales", "other"]).nullable() }).strict();

/**
 * PUT /api/campaigns/kind `{ campaign, kind }` — the owner's mark on a campaign (D231): `sales`, `other` (hiring, followers…: not judged by orders), or `null` to take the mark off and let Meta's objective
 * decide again. Owner only; audited; the campaign must exist. Nothing is sent to Meta.
 */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "الحملة أو النوع مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const { campaign, kind } = parsed.data;
    const exists = await db.campaign.findUnique({ where: { metaId: campaign }, select: { metaId: true } });
    if (!exists) throw new HttpError(404, "ما لقينا هالحملة");
    await mutateSetting("campaign.kind", async (current) => {
      const next = { ...normalizeKinds(current) };
      if (kind) next[campaign] = kind;
      else delete next[campaign];
      return { value: next, result: null };
    }, caller.id);
    forget("numbers:");
    await audit({ type: "user", id: caller.id }, "campaign.kind", { type: "campaign", id: campaign }, { after: { kind } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
