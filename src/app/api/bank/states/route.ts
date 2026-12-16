import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { StatesError, refreshStates } from "@/server/bank-states";
import { getSetting } from "@/server/settings";
import { parseLives } from "@/core/bank-page";

/** the page asks to count by itself (`?auto=1`): the site answers «not now» when the last count is younger than this, whoever asks and from however many tabs */
const AUTO_GAP_MS = 10 * 60_000;

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/bank/states — «حدّث الحالات»: moves the bank's videos by the real ads (جديد → بالإعلان → ناجح · مظلوم · فاشل). Owner only, on demand, never by itself; writes only the bank's own rows. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    if (new URL(req.url).searchParams.get("auto") === "1") {
      const at = parseLives(await getSetting("bank.lives")).builtAt;
      if (at && Date.now() - Date.parse(at) < AUTO_GAP_MS) return NextResponse.json({ ok: true, skipped: true });
    }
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
