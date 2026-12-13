import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { refreshBankSnapshot } from "@/server/bank-table";

export const dynamic = "force-dynamic";

/** POST /api/bank/refresh — «حدّث الآن»: builds the bank table once more (reads the sheets, read only). At most one try every ten minutes. Owner only. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في شيت نقراه");
    const r = await refreshBankSnapshot(new Date());
    if (!r.ok) return NextResponse.json({ ok: false, error: `جرّبنا قبل شوي، استنى ${r.waitedMin} دقيقة` }, { status: 429 });
    return NextResponse.json({ ok: r.snapshot.error === null, error: r.snapshot.error, builtAt: r.snapshot.builtAt });
  } catch (e) {
    return errorResponse(e);
  }
}
