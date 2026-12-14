import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { setWorkerJob, workerJobsView } from "@/server/worker-jobs";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const Body = z.object({ key: z.string().min(1).max(60), on: z.boolean() });

/** GET /api/worker-jobs — the site's own clock jobs and whether each is on. Owner only. */
export async function GET() {
  try {
    await requireCapability("owner_only");
    return NextResponse.json({ jobs: await workerJobsView() }, { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/worker-jobs {key, on} — switches one job on or off. Owner only, logged. */
export async function POST(req: Request) {
  try {
    const caller = await requireCapability("owner_only");
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "اختار مهمة وشغّلها أو طفّيها");
    return NextResponse.json({ jobs: await setWorkerJob(parsed.data.key, parsed.data.on, caller.id) }, { headers: NO_STORE });
  } catch (e) {
    return errorResponse(e);
  }
}
