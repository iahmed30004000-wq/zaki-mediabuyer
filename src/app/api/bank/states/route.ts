import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { StatesError, refreshStates } from "@/server/bank-states";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/bank/states — «حدّث الحالات»: moves the bank's videos by the real ads (جديد → بالإعلان → ناجح · مظلوم · فاشل). Owner only, on demand, never by itself; writes only the bank's own rows. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    const report = await refreshStates(new Date()).catch(async (e: unknown) => {
      if (e instanceof StatesError) {
        if (e.changed) await audit({ type: "user", id: caller.id }, "bank.states_refresh", undefined, { after: { changed: e.changed, partial: true } }).catch(() => undefined);
        throw new HttpError(409, e.message);
      }
      throw e;
    });
    await audit({ type: "user", id: caller.id }, "bank.states_refresh", undefined, { after: { checked: report.checked, changed: report.changed, skipped: report.skipped } }).catch(() => undefined);
    return NextResponse.json({ ok: true, ...report });
  } catch (e) {
    return errorResponse(e);
  }
}
