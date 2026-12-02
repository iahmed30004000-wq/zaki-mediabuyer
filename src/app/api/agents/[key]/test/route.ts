import { NextResponse } from "next/server";
import { agentTest } from "@/core/agent-test";
import { errorResponse, HttpError, requireCapability } from "@/server/auth";
import { LOG_AGENT_KEYS, loadAgentLinks } from "@/server/agent-link";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/agents/<key>/test — «جرّب الاتصال» for an agent that reports its own runs (Muse · Claude · Hermes). A READ of what the site already knows: the team entry, the keys, when they were last used, the runs
 * the agent wrote. Nothing is sent to the agent or anywhere, nothing is written, and no key is ever in the answer. Owner only.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  try {
    await requireCapability("owner_only");
    const { key } = await ctx.params;
    if (!LOG_AGENT_KEYS.includes(key)) throw new HttpError(404, "وكيل مش معروف");
    const [actor, link, jobs, last] = await Promise.all([
      db.actor.findUnique({ where: { key } }),
      loadAgentLinks([key]),
      db.workflow.count({ where: { assigneeKey: key, archivedAt: null, mergedInto: null, enabled: true } }),
      db.workflowRun.findFirst({ where: { doneBy: key, status: { notIn: ["missed", "queued"] } }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
    ]);
    const f = link.get(key)?.facts;
    const out = agentTest({ name: actor?.name ?? key, inDirectory: !!actor, keys: f?.keys ?? 0, lastHeard: f?.lastSeenAt ?? null, loggedRuns: f?.loggedRuns ?? 0, lastRunAt: last?.startedAt ?? null, jobs }, new Date());
    return NextResponse.json(out);
  } catch (e) {
    return errorResponse(e);
  }
}
