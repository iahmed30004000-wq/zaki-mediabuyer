import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { saveCourier } from "@/server/couriers";

export const dynamic = "force-dynamic";

/** PUT /api/couriers/:code { name?, hasApi?, baseUrl?, companyId? } — saved on the site. Owner only, audited. */
export async function PUT(req: Request, { params: paramsP }: { params: Promise<{ code: string }> }) {
  const { code } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    await saveCourier(code, await req.json().catch(() => null), caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
