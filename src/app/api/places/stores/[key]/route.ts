import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, requireCapability } from "@/server/auth";
import { patchStore } from "@/server/places";

export const dynamic = "force-dynamic";

/** PATCH /api/places/stores/:key { name?, countryKey?, currency?, omsStoreId?, active? }. Owner only, audited. */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    return NextResponse.json({ ok: true, store: await patchStore(key, await req.json().catch(() => null), { type: "user", id: caller.id }) });
  } catch (e) {
    return errorResponse(e);
  }
}
