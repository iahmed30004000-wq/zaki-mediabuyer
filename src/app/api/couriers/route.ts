import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { listCouriers } from "@/server/couriers";

export const dynamic = "force-dynamic";

/** GET /api/couriers — the shipping companies and what each holds. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    if (isDemo(process.env)) return NextResponse.json({ defaultBase: "", couriers: [] });
    return NextResponse.json(await listCouriers(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
