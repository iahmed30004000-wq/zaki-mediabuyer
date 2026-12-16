import { NextResponse } from "next/server";
import { z } from "zod";
import { proposeBudget } from "@/server/ads-actions";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { isDemo } from "@/core/readiness";

const Body = z.object({ objectType: z.enum(["campaign", "adset"]), objectId: z.string().min(3), dailyBudget: z.number().finite() }).strict();

/**
 * POST /api/objects/budget — the daily budget a person typed for an ad set or a campaign (D349): a RAISE is a proposal like «اقترح زيادة» (only a person's yes on the site executes it, after the trial); a CUT only lowers spend and goes the way of «اوقف». Only on an account that is switched to «قراءة وكتابة».
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("ads.propose");
    if (isDemo(process.env)) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    return NextResponse.json({ ok: true, ...(await proposeBudget(parsed.data, caller)) });
  } catch (e) {
    return errorResponse(e);
  }
}
