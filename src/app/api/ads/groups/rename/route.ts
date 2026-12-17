import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { proposeRename } from "@/server/group-rename";

export const dynamic = "force-dynamic";
const Body = z.strictObject({ adSetId: z.string().regex(/^\d{5,25}$/, "رقم المجموعة مش صحيح"), name: z.string().trim().min(1, "اكتب الاسم الجديد").max(200, "الاسم طويل") });

/** POST /api/ads/groups/rename {adSetId, name} — ask to rename an ad group. One change that waits for a person's approval on the site (Meta is written only after it, then read back); nothing is written from here. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("ads.propose");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "طلب غير مفهوم");
    if (caller.demo) return NextResponse.json({ ok: true, demo: true });
    const out = await proposeRename(parsed.data, caller);
    return NextResponse.json({ ok: true, changeSetId: out.changeSet.id, state: out.changeSet.state, from: out.from, to: out.to }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
