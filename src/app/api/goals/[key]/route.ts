import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { GoalPatch, GoalRefused, deleteGoal, updateGoal } from "@/server/goals";

export const dynamic = "force-dynamic";

/** PATCH /api/goals/:key — a word changed, the number, the switch. */
export async function PATCH(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = GoalPatch.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues.find((i) => i.path[0] === "scope")?.message ?? "الهدف مش مفهوم");
    try {
      if (!(await updateGoal(key, parsed.data, { type: "user", id: caller.id }))) throw new HttpError(404, "الهدف مش موجود");
      return NextResponse.json({ ok: true });
    } catch (e) {
      if (e instanceof GoalRefused) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE /api/goals/:key — archived (what it counted stays). */
export async function DELETE(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const { key } = await paramsP;
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    if (!(await deleteGoal(key, { type: "user", id: caller.id }))) throw new HttpError(404, "الهدف مش موجود");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
