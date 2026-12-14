import { NextResponse } from "next/server";
import { ButtonCall } from "@/core/result-buttons";
import { isDemo } from "@/core/readiness";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { applyButtonCall } from "@/server/result-buttons";

export const dynamic = "force-dynamic";

/** POST /api/results/buttons — one change of a decision button (add · rename · its effect · hide): a signed-in person who may edit tasks, never an agent; audited; a sentence when refused. The demo writes nothing. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("tasks.manage");
    const call = ButtonCall.safeParse(await req.json().catch(() => null));
    if (!call.success) throw new HttpError(400, "الطلب مش مفهوم");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const r = await applyButtonCall(call.data, { type: "user", id: caller.id });
    if (!r.ok) throw new HttpError(400, r.sentence);
    return NextResponse.json({ ok: true, changed: r.changed });
  } catch (e) {
    return errorResponse(e);
  }
}
