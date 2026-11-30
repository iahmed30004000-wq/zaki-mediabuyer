import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { claudeSpend } from "@/server/brain";
import { getSetting, setSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

/** GET /api/tasks/claude-cap — the monthly limit of Claude's paid interface for the tasks, and what was spent this month. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ cap: Number(await getSetting("tasks.claude_cap")), spent: await claudeSpend() });
  } catch (e) {
    return errorResponse(e);
  }
}

const Save = z.object({ cap: z.number().finite().min(0).max(10_000) }).strict();

/** PUT /api/tasks/claude-cap — the limit in USD; 0 stops every call. */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "اكتب رقم من 0 لـ10000");
    await setSetting("tasks.claude_cap", b.data.cap, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
