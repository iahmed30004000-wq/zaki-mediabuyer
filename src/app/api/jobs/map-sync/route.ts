import { NextResponse } from "next/server";
import { z } from "zod";
import { TaskMap } from "@/core/job-map-sync";
import { isDemo } from "@/core/readiness";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { applyMap, previewMap } from "@/server/job-map-sync";

export const dynamic = "force-dynamic";

const Body = z.object({ map: TaskMap, apply: z.boolean().default(false), expectRemove: z.number().int().min(0).max(500).optional() }).strict();

/**
 * POST /api/jobs/map-sync { map, apply?, expectRemove? } — «خريطة المهام المعتمدة» (D123). Without `apply` it only says what would happen. With it, the tasks
 * the preview listed are deleted for good, the new ones made and their cards linked; `expectRemove` must be the preview's number. The owner only.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) throw new HttpError(409, "بالوضع التجريبي ما بتتغيّر المهام");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, `الخريطة مش مفهومة: ${parsed.error.issues[0]?.path.join(".") ?? ""}`);
    const { map, apply, expectRemove } = parsed.data;
    if (!apply) return NextResponse.json({ ok: true, preview: await previewMap(map) }, { headers: { "Cache-Control": "no-store" } });
    if (expectRemove === undefined) throw new HttpError(400, "عاين أول، وبعدين نفّذ");
    return NextResponse.json({ ok: true, result: await applyMap(map, expectRemove, { type: "user", id: caller.id }) });
  } catch (e) {
    return errorResponse(e);
  }
}
