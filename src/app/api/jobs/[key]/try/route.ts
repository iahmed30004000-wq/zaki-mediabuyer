import { NextResponse } from "next/server";
import { isDemo } from "@/core/readiness";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { tryJob } from "@/server/try-run";
import { ExecRefused } from "@/server/step-exec";
import { UnknownJob } from "@/server/workflows";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST /api/jobs/<key>/try — «جرّب»: the REAL reads of the job, and every write only shown («هاد اللي كان رح ينعمل»). Not a run: no run row, no counter, no notice, nothing queued, nothing sent. The report is kept on the job.
 */
export async function POST(_req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("work.control");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true, steps: [] });
    try {
      return NextResponse.json(await tryJob(params.key, { type: "user", id: caller.id }));
    } catch (e) {
      if (e instanceof ExecRefused) throw new HttpError(e.status, e.message);
      if (e instanceof UnknownJob) throw new HttpError(404, "المهمة مش موجودة");
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
