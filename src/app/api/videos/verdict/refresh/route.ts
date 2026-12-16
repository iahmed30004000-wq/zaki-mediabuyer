import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { VerdictBusy, refreshVerdictSnapshot } from "@/server/verdict-snapshot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/videos/verdict/refresh — «حدّث الحكم» on the campaigns table: reads the verdicts of the real numbers and keeps the copy the table shows. Owner only, on demand; it stops nothing, proposes nothing, tells no one. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في إعلانات حقيقية");
    const { snap, fresh } = await refreshVerdictSnapshot(new Date()).catch((e: unknown) => {
      if (e instanceof VerdictBusy) throw new HttpError(429, e.message);
      console.error("verdict snapshot", e);
      throw new HttpError(500, "ما قدرنا نحسب الحكم، جرّب كمان شوي");
    });
    if (fresh) await audit({ type: "user", id: caller.id }, "verdict.snapshot_refresh", { type: "setting", id: "verdict.snapshot" }, { after: { groups: Object.keys(snap.groups).length, ads: Object.keys(snap.ads).length } }).catch(() => undefined);
    return NextResponse.json({ ok: true, fresh, builtAt: snap.builtAt, gate: snap.gate, stale: snap.stale, groups: Object.keys(snap.groups).length, ads: Object.keys(snap.ads).length });
  } catch (e) {
    return errorResponse(e);
  }
}
