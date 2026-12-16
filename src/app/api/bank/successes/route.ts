import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { StatesError, loadSuccesses } from "@/server/bank-states";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/bank/successes — «حلّل الناجح»: the successes of the bank as numbers (per product and country: how many, real orders, cost, hours, makers, the best three). Owner only, on demand, reads only. */
export async function GET() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    const view = await loadSuccesses().catch((e: unknown) => {
      if (e instanceof StatesError) throw new HttpError(409, e.message);
      throw e;
    });
    return NextResponse.json({ ok: true, ...view });
  } catch (e) {
    return errorResponse(e);
  }
}
