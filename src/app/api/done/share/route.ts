import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { summaryOfDay } from "@/core/day";
import { TOPIC } from "@/core/telegram-topics";
import { sendReport } from "@/server/topics";
import { loadDay, readDay } from "@/lib/day-view";
import { audit } from "@/server/audit";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/done/share?day=2026-11-14 — the day (what was done, what is planned) as a short summary on the owner's Telegram topic «تقارير وأداء».
 * The text is written by the code (src/core/day.ts) from the same lines the screen shows. This only reports.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("money.view");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const data = await loadDay(readDay(new URL(req.url).searchParams.get("day") ?? undefined));
    // T9 · D168: a summary goes to the topic «تقارير وأداء»; a topic that is not set stops here with the sentence that says so
    const sent = await sendReport(TOPIC.reports, summaryOfDay(data.title, data.done, data.planned, data.demo));
    if (!sent.ok) throw new HttpError(sent.missing ? 409 : sent.retryable ? 502 : 409, sent.error);
    await audit({ type: "user", id: caller.id }, "done.share_telegram", { type: "day", id: data.day });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
