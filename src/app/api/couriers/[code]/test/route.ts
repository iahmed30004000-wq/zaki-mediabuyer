import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { testCourier } from "@/server/couriers";

export const dynamic = "force-dynamic";

/** POST /api/couriers/:code/test — one status read of the courier's newest parcel. Owner only, audited. */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ code: string }> }) {
  const { code } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: false, message: "بالوضع التجريبي ما في فحص" });
    return NextResponse.json(await testCourier(code, caller.id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
