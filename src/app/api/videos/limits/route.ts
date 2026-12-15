import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { approveLimits, LimitsError, loadVideoBank, rollupVideos } from "@/server/video-bank";
import { isDemo } from "@/core/readiness";

export const dynamic = "force-dynamic";

const Body = z.union([z.object({ action: z.literal("rollup") }).strict(), z.object({ action: z.literal("approve"), limits: z.record(z.string(), z.number().nullable()) }).strict()]);

/** GET /api/videos/limits — the limits in force (none until he approves) and the last roll-up with the proposal. */
export async function GET() {
  try {
    await requireCapability("ads.view");
    if (isDemo(process.env)) return NextResponse.json({ limits: null, approvedAt: null, snapshot: null });
    return NextResponse.json(await loadVideoBank());
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/videos/limits — «احسب هلق» builds the roll-up and the proposal; «وافق» puts a set of limits in force. Owner only; nothing here touches Meta. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "طلب غير مفهوم");
    try {
      if (parsed.data.action === "rollup") return NextResponse.json({ ok: true, snapshot: await rollupVideos(new Date(), caller.id) });
      return NextResponse.json({ ok: true, limits: await approveLimits(parsed.data.limits, caller.id) });
    } catch (e) {
      if (e instanceof LimitsError) throw new HttpError(400, e.message);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
