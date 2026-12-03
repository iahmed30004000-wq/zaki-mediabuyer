import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { patchCountry } from "@/server/places";

export const dynamic = "force-dynamic";

/** PATCH /api/places/countries/:key { nameAr?, currency?, active? } — a country is switched on or off, never deleted. Owner only, audited. */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    return NextResponse.json({ ok: true, country: await patchCountry(key, await req.json().catch(() => null), { type: "user", id: caller.id }) });
  } catch (e) {
    return errorResponse(e);
  }
}
