import { NextResponse } from "next/server";
import { errorResponse, requireCapability } from "@/server/auth";
import { listHandoffs } from "@/server/handoffs";
import { listWorkflows, runViewFor } from "@/server/workflows";

export const dynamic = "force-dynamic";

/** GET /api/workflow/live — every workflow with its last run, the run that is moving now, its next run, and what is waiting in the handoff queue. The open page asks every few seconds. */
export async function GET() {
  try {
    const caller = await requireCapability("work.view");
    const [all, handoffs] = await Promise.all([listWorkflows(), listHandoffs({ status: ["open", "claimed"] })]);
    // the last run and the live one carry the result: each role reads them as it may (D268)
    const workflows = all.map((w) => ({ ...w, lastRun: w.lastRun ? runViewFor(caller.role, w.lastRun, w.domain) : null, live: w.live ? runViewFor(caller.role, w.live, w.domain) : null }));
    return NextResponse.json({ workflows, handoffs, at: new Date().toISOString() });
  } catch (e) {
    return errorResponse(e);
  }
}
