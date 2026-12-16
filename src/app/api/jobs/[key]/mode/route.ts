import { NextResponse } from "next/server";
import { z } from "zod";
import { isDemo } from "@/core/readiness";
import { JOB_MODES } from "@/core/job-mode";
import { HttpError, errorResponse, requireCapability } from "@/server/auth";
import { ModeRefused, setJobMode } from "@/server/job-mode";
import { UnknownJob } from "@/server/workflows";

export const dynamic = "force-dynamic";

const Body = z.object({ mode: z.enum(JOB_MODES) }).strict();

/** POST /api/jobs/<key>/mode — «عارض» · «منفّذ بزر تأكيد» · «منفّذ». To either executing mode only after a passed try (409 «جرّبها مرة بنجاح قبل»). Spends nothing, touches no Meta. */
export async function POST(req: Request, { params: paramsP }: { params: Promise<{ key: string }> }) {
  const params = await paramsP;
  try {
    const caller = await requireCapability("work.control");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار عارض أو منفّذ بزر تأكيد أو منفّذ");
    try {
      return NextResponse.json({ ok: true, ...(await setJobMode(params.key, parsed.data.mode, { type: "user", id: caller.id })) });
    } catch (e) {
      if (e instanceof ModeRefused) throw new HttpError(e.status, e.message);
      if (e instanceof UnknownJob) throw new HttpError(404, "المهمة مش موجودة");
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
