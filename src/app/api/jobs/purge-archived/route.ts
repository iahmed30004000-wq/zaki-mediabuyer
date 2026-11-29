import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { purgeArchived } from "@/server/workflow-delete";
import { isDemo } from "@/core/readiness";

export const dynamic = "force-dynamic";

/** POST /api/jobs/purge-archived — «احذف كل المؤرشف»: every archived task goes for good (D85). The owner only; a task that is going right now is left and counted. */
export async function POST() {
  try {
    const caller = await requireCapability("owner_only");
    if (isDemo(process.env) || caller.demo) return NextResponse.json({ ok: true, demo: true });
    return NextResponse.json({ ok: true, ...(await purgeArchived({ type: "user", id: caller.id })) });
  } catch (e) {
    return errorResponse(e);
  }
}
