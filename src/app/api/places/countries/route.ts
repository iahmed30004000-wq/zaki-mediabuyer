import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { addCountry } from "@/server/places";

export const dynamic = "force-dynamic";

/** POST /api/places/countries { key, nameAr, currency } — a new country, switched on. Owner only, audited. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    return NextResponse.json({ ok: true, country: await addCountry(await req.json().catch(() => null), { type: "user", id: caller.id }) });
  } catch (e) {
    return errorResponse(e);
  }
}
