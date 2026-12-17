import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { sanitizePrefs, savePagePrefs } from "@/server/ads-page-prefs";

const Body = z.object({ cards: z.array(z.string().max(30)).max(20).optional(), hidden: z.array(z.string().max(40)).max(500).optional(), pinned: z.array(z.string().max(40)).max(50).optional(), perPage: z.number().int("اكتب عدد صحيح").min(3, "3 على الأقل").max(50, "50 بالكتير").optional(), last: z.partialRecord(z.enum(["campaigns", "bank", "tests"]), z.string().max(400)).optional() }).strict();

/** PUT /api/ads/page-prefs — the small cards, the hidden and the pinned ad-set cards this person wants on the ads page, saved for them (not for the team). */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("ads.view");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    if (caller.demo) return NextResponse.json({ ok: true, demo: true, prefs: sanitizePrefs(parsed.data) });
    return NextResponse.json({ ok: true, prefs: await savePagePrefs(caller.id, parsed.data) });
  } catch (e) {
    return errorResponse(e);
  }
}
