import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadAdsHistory } from "@/server/ads-history";

export const dynamic = "force-dynamic";

/** GET /api/ads/history?level=campaign|adset|ad&id= — the log of one campaign, ad set or ad: every raise, return, stop and start on it (and on what is under it) with the time, who and why. Reads only. */
export async function GET(req: Request) {
  try {
    await requireCapability("ads.view");
    const u = new URL(req.url);
    const level = u.searchParams.get("level");
    const id = u.searchParams.get("id") ?? "";
    if ((level !== "campaign" && level !== "adset" && level !== "ad") || !/^[0-9]{5,25}$/.test(id)) throw new HttpError(400, "طلب غير مفهوم");
    const events = await loadAdsHistory(level, id);
    if (!events) throw new HttpError(404, "العنصر مش موجود");
    return NextResponse.json({ ok: true, events: events.map((e) => ({ at: e.at.toISOString(), kind: e.kind, text: e.text })) });
  } catch (e) {
    return errorResponse(e);
  }
}
