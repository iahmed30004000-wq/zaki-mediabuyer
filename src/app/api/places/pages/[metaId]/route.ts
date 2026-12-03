import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { linkPage } from "@/server/places";

export const dynamic = "force-dynamic";

const Body = z.object({ storeKey: z.string().trim().toLowerCase().min(1).max(40).nullable() }).strict();

/** PUT /api/places/pages/:metaId { storeKey } — links a page to a store (null unlinks it). Owner only, audited. */
export async function PUT(req: Request, { params: paramsP }: { params: Promise<{ metaId: string }> }) {
  const { metaId } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار المتجر");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await linkPage(metaId, parsed.data.storeKey, { type: "user", id: caller.id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
