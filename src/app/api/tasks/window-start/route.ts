import { NextResponse } from "next/server";
import { z } from "zod";
import { GRACE_MIN_RANGE, SILENCE_MIN_RANGE } from "@/core/task-window";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setSetting } from "@/server/settings";
import { loadSilenceRule, loadWindowStarts } from "@/server/task-window";

export const dynamic = "force-dynamic";

/** GET /api/tasks/window-start — the window a NEW task starts with, by its kind of doer, and how the silence limit follows a task's length (v7 · step 2, D244). Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ starts: await loadWindowStarts(), rule: await loadSilenceRule() });
  } catch (e) {
    return errorResponse(e);
  }
}

const grace = z.number().int().min(GRACE_MIN_RANGE.min).max(GRACE_MIN_RANGE.max);
const silence = z.number().int().min(SILENCE_MIN_RANGE.min).max(SILENCE_MIN_RANGE.max);
const One = z.object({ graceMin: grace, silenceMin: silence }).strict();
const Save = z
  .object({
    starts: z.object({ site: One, agent: One }).strict(),
    rule: z.object({ factor: z.number().min(1).max(20), floorMin: silence, ceilMin: silence }).strict().refine((r) => r.ceilMin >= r.floorMin, "الحد الأعلى لازم يكون أكبر من الأدنى"),
  })
  .strict();

/** PUT /api/tasks/window-start — saves both. Tasks that exist keep their own window: this is where the NEXT ones start (and what «رجّعها لبداية المنفّذ» on a task page goes back to). */
export async function PUT(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const b = Save.safeParse(await req.json().catch(() => null));
    if (!b.success) throw new HttpError(400, "الأرقام برّا الحد: " + b.error.issues.slice(0, 2).map((i) => i.message).join(" · "));
    await setSetting("tasks.window_start", b.data.starts, caller.id);
    await setSetting("tasks.silence_rule", b.data.rule, caller.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
