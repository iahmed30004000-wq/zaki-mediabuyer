import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { tidyJobs } from "@/server/job-map";

export const dynamic = "force-dynamic";

const Key = z.string().trim().min(1).max(80);
const Body = z
  .object({
    merges: z.array(z.object({ keep: Key, drop: Key }).strict()).max(50).default([]),
    archive: z.array(Key).max(100).default([]),
    /** an old screen may still send it: the numbers are never changed now (T6 · D156), so it is read and ignored */
    renumber: z.boolean().optional(),
  })
  .strict()
  .refine((b) => b.merges.length > 0 || b.archive.length > 0, "اختار على الأقل مهمة تدمجها أو تأرشفها");

/**
 * POST /api/jobs/tidy — «نظّف المكرّر» (docs/rebuild-v6/01-model.md §12): `{ merges: [{ keep, drop }], archive: [key] }`. The pairs the owner chose are merged into the job that keeps
 * their history, the jobs that never ran are put away (nothing is deleted). No job is renumbered (T6 · D156): a number stays its job's for good, and the merged one reads «مدموجة بـ#X». It touches nothing on Meta and spends nothing.
 */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("work.control");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "طلب غير مفهوم");
    const { merges, archive } = parsed.data;
    return NextResponse.json({ ok: true, ...(await tidyJobs({ merges, archive }, { type: "user", id: caller.id })) });
  } catch (e) {
    return errorResponse(e);
  }
}
