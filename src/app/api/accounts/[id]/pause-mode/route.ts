import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/server/db";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { isDemo } from "@/core/readiness";
import { setPauseMode } from "@/server/pause-request";

const Body = z.object({ mode: z.enum(["auto", "manual"]), confirmed: z.literal(true) });

/**
 * POST /api/accounts/:metaId/pause-mode — the owner says who pauses a losing ad on ONE account: the site («تلقائي», today's rule) or himself («يدوي», the site only raises the alarm).
 * The owner only, with his confirmation in the request, logged with before and after. It does not touch what the account may do (its permission, its level) or the hourly safety.
 */
export async function POST(req: Request, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "لازم تأكيدك على التغيير");
    if (isDemo(process.env)) return NextResponse.json({ ok: true, demo: true });
    const account = await db.adAccount.findUnique({ where: { metaId: params.id }, select: { metaId: true } });
    if (!account) throw new HttpError(404, "الحساب مش موجود");
    const r = await setPauseMode(account.metaId, parsed.data.mode, caller.id);
    return NextResponse.json({ ok: true, mode: r.after, before: r.before });
  } catch (e) {
    return errorResponse(e);
  }
}
