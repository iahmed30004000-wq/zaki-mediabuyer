import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadVideoHistory } from "@/server/bank-history";

export const dynamic = "force-dynamic";

/** GET /api/bank/video-history?id= — the record of one bank video: when it came, when it went up to Meta, which ad sets it ran in, and every stop, start and budget change with the time, who and why. Reads only; for whoever sees the ads. */
export async function GET(req: Request) {
  try {
    await requireCapability("ads.view");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) throw new HttpError(400, "رقم الفيديو مش مفهوم");
    const events = await loadVideoHistory(id);
    if (!events) throw new HttpError(404, "الفيديو مش بالبنك");
    return NextResponse.json({ ok: true, events: events.map((e) => ({ at: e.at.toISOString(), kind: e.kind, text: e.text })) });
  } catch (e) {
    return errorResponse(e);
  }
}
