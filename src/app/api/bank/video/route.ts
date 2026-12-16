import { NextResponse } from "next/server";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { loadVideoDetails } from "@/server/bank-details";

export const dynamic = "force-dynamic";

/** GET /api/bank/video?id= — «تفاصيل الأرقام» of one video of the bank. Reads only; for whoever sees the ads. */
export async function GET(req: Request) {
  try {
    await requireCapability("ads.view");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[A-Za-z0-9_-]{10,40}$/.test(id)) throw new HttpError(400, "رقم الفيديو مش مفهوم");
    const d = await loadVideoDetails(id);
    if (!d) throw new HttpError(404, "الفيديو مش بالبنك");
    return NextResponse.json({ ok: true, details: d });
  } catch (e) {
    return errorResponse(e);
  }
}
