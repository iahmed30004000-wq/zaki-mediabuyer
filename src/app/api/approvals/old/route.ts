import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/core/roles";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { closeOldRequests, keepOldRequests, markEndedNoteTold } from "@/server/old-requests";

export const dynamic = "force-dynamic";

const Body = z.object({ action: z.enum(["close_all", "keep", "told"]), until: z.string().datetime().optional() });

/**
 * POST /api/approvals/old {action: close_all | keep | told, until} — the home card «طلبات قديمة» (v7 · 1-B): close the listed old requests (never approves one), keep them, or close the note «انتهت بلا قرار».
 * `until` is the moment the list was drawn: only requests made before it are touched.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("inbox.view");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    const { action, until } = parsed.data;
    if (action === "told") {
      // the note is the owner's: closing it is his (it is closed for everyone)
      if (!can(caller.role, "owner_only")) throw new HttpError(403, "الملاحظة للمالك");
      await markEndedNoteTold(caller.id);
      return NextResponse.json({ ok: true });
    }
    if (!until) throw new HttpError(400, "لازم وقت رسم القائمة");
    if (action === "keep") return NextResponse.json({ ok: true, kept: await keepOldRequests(caller, new Date(until)) });
    return NextResponse.json({ ok: true, ...(await closeOldRequests(caller, new Date(until))) });
  } catch (e) {
    return errorResponse(e);
  }
}
