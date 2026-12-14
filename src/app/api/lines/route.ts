import { NextResponse } from "next/server";
import { LineCall } from "@/core/business-lines-call";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { applyLineCall, loadLines } from "@/server/business-lines";
import { loadPlaces } from "@/server/places";

export const dynamic = "force-dynamic";

/** GET /api/lines — the owner reads every line (hidden and merged too, with his notes). The lines are his own plans: no other role reads them here. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    const [lines, places] = await Promise.all([loadLines(), loadPlaces()]);
    // the countries the site has a row for: the only ones a line may name
    return NextResponse.json({ lines, countries: places.countries.map((c) => ({ key: c.key, nameAr: c.nameAr })) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/lines — one edit: add · rename · note · countries · hide · merge · un-merge, or the order. Owner only, audited, a sentence when it is refused. An agent makes none. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const call = LineCall.safeParse(await req.json().catch(() => null));
    if (!call.success) throw new HttpError(400, "الطلب مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await applyLineCall(call.data, { type: "user", id: caller.id });
    if (!r.ok) throw new HttpError(400, r.sentence);
    return NextResponse.json({ ok: true, changed: r.changed, key: r.key });
  } catch (e) {
    return errorResponse(e);
  }
}
