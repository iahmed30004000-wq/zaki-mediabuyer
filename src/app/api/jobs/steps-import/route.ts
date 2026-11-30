import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { StepsMap } from "@/core/steps-import";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { applySteps, previewSteps } from "@/server/steps-import";

export const dynamic = "force-dynamic";

const Body = z.object({ map: z.unknown(), apply: z.boolean(), expectAdd: z.number().int().min(0).optional() }).strict();

/** POST /api/jobs/steps-import — owner only: look at a pasted list of steps (`apply: false`), or write it into the tasks that have none. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بيتغيّر شي");
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "الطلب مش مفهوم");
    const map = StepsMap.safeParse(body.data.map);
    if (!map.success) throw new HttpError(400, `قائمة الخطوات مش مفهومة: ${map.error.issues[0]?.path.join(".") ?? ""} ${map.error.issues[0]?.message ?? ""}`.trim());
    if (!body.data.apply) return NextResponse.json({ preview: await previewSteps(map.data) });
    if (body.data.expectAdd === undefined) throw new HttpError(400, "عاين أول");
    return NextResponse.json({ result: await applySteps(map.data, body.data.expectAdd, { type: "user", id: caller.id }) });
  } catch (e) {
    return errorResponse(e);
  }
}
