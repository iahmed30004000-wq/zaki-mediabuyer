import { NextResponse } from "next/server";
import { parseIntakeConfig } from "@/core/bank-intake";
import { isDemo } from "@/core/readiness";
import { driveFromEnv } from "@/adapters/drive";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { IntakeUnavailable, dbStore, driveReader, runBankIntake } from "@/server/bank-intake";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

let running = false;

/** POST /api/bank/intake — «اقرا هلق»: reads the Drive folder once (read only) and keeps the new videos' text and link. Owner only; one at a time; nothing runs by itself. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما في درايف نقراه");
    const cfg = parseIntakeConfig(await getSetting("bank.intake"));
    if (!cfg.folderId) throw new HttpError(400, "اكتب رقم مجلد «كل الفيديوهات» أول");
    const drive = driveFromEnv();
    if (!drive) throw new HttpError(400, "جوجل مش مربوط");
    if (running) throw new HttpError(429, "القراءة شغّالة هلق، استنى شوي");
    running = true;
    try {
      const report = await runBankIntake(driveReader(drive), dbStore, cfg, new Date()).catch((e: unknown) => {
        if (e instanceof IntakeUnavailable) throw new HttpError(502, "ما قدرنا نقرا مجلد الدرايف: تأكد إنو مشارك مع حساب الموقع ورقمو صح");
        throw e;
      });
      return NextResponse.json({ ok: true, ...report });
    } finally {
      running = false;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
