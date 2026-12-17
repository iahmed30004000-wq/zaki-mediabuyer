import { NextResponse } from "next/server";
import { parseIntakeConfig } from "@/core/bank-intake";
import { isDemo } from "@/core/readiness";
import { driveFromEnv } from "@/adapters/drive";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { audit } from "@/server/audit";
import { finalsDrive, finalsStore, runFinalsRead } from "@/server/bank-finals";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let running = false;

/** POST /api/bank/finals — «اقرا الفيديوهات النهائية»: walks the owner's final-videos folders once (read only) and adds every new video to the bank. Owner only; one at a time (the worker does the same walk by itself every few minutes). */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في درايف نقراه");
    const cfg = parseIntakeConfig(await getSetting("bank.intake"));
    if (cfg.finalsFolders.length === 0) throw new HttpError(400, "اكتب رقم مجلد الفيديوهات النهائية أول");
    const drive = driveFromEnv();
    if (!drive) throw new HttpError(400, "جوجل مش مربوط");
    if (running) throw new HttpError(429, "القراءة شغّالة هلق، استنى شوي");
    running = true;
    try {
      const report = await runFinalsRead(finalsDrive(drive), finalsStore, cfg.finalsFolders, cfg.country || null, new Date(), undefined, cfg.finalsMakers).catch((e: unknown) => {
        if (e instanceof HttpError) throw e;
        throw new HttpError(502, "ما قدرنا نقرا مجلدات الدرايف: تأكد إنها مشاركة مع حساب الموقع وإن أرقامها صح");
      });
      // counts only: the folders read, the files seen and the videos added
      await audit({ type: "user", id: caller.id }, "bank.finals_read", undefined, { after: { folders: report.folders, files: report.files, added: report.added } }).catch(() => undefined);
      return NextResponse.json({ ok: true, ...report });
    } finally {
      running = false;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
