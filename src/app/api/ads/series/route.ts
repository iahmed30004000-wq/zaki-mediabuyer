import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadAdSetSeries } from "@/server/ads-series";

export const dynamic = "force-dynamic";

/** GET /api/ads/series?id= — the last 14 days of one ad set (spend, pixel purchases) for its small chart. Reads only. */
export async function GET(req: Request) {
  try {
    await requireCapability("ads.view");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9]{5,25}$/.test(id)) throw new HttpError(400, "طلب غير مفهوم");
    const days = await loadAdSetSeries(id);
    if (!days) throw new HttpError(404, "المجموعة مش موجودة");
    return NextResponse.json({ ok: true, days });
  } catch (e) {
    return errorResponse(e);
  }
}
