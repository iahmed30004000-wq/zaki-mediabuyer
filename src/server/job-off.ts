/**
 * WHY IS THIS JOB OFF, AND WHO TURNED IT OFF — the server side of src/core/job-off.ts. Read-only: it reads the audit log and the team, writes nothing, and never touches Meta.
 */
import { offStory, type OffActor, type OffAuditRow, type OffStory } from "@/core/job-off";
import { db } from "./db";

const ACTIONS = ["workflow.update", "work.decision", "workflow.finished"];

/** The story of one job. Null: no such job. */
export async function jobOffStory(key: string): Promise<OffStory | null> {
  const wf = await db.workflow.findUnique({ where: { key } });
  if (!wf) return null;
  const [own, lists] = await Promise.all([
    db.auditLog.findMany({ where: { targetType: "workflow", targetId: { in: [wf.id, wf.key] }, action: { in: ACTIONS } }, orderBy: { createdAt: "desc" }, take: 50 }),
    // «replace»: the agent's list left it out — one audit row for all the jobs it finished, naming the keys
    db.auditLog.findMany({ where: { action: "workflow.push_jobs", targetType: "workflow", targetId: "map" }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const rows = [...own, ...lists] as unknown as (OffAuditRow & { actorId: string | null })[];
  const userIds = [...new Set(rows.filter((r) => r.actorType === "user" && r.actorId).map((r) => r.actorId!))];
  // an agent's calls are audited as «mcp:<the token's name>» (src/app/mcp/route.ts): the token says which agent it is
  const tokenNames = [...new Set(rows.filter((r) => r.actorType === "agent" && r.actorId?.startsWith("mcp:")).map((r) => r.actorId!.slice(4)))];
  const [users, tokens] = await Promise.all([
    userIds.length ? db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, role: true } }) : Promise.resolve([]),
    tokenNames.length ? db.apiToken.findMany({ where: { name: { in: tokenNames } }, select: { name: true, actorKey: true } }) : Promise.resolve([]),
  ]);
  const keyOf = new Map(tokens.map((t) => [t.name, t.actorKey]));
  const agentKeys = [...new Set([...keyOf.values()].filter((k): k is string => !!k))];
  const actors = agentKeys.length ? await db.actor.findMany({ where: { key: { in: agentKeys } }, select: { key: true, name: true } }) : [];
  const actorName = new Map(actors.map((a) => [a.key, a.name]));
  const user = new Map(users.map((u) => [u.id, u]));
  const agentName = (id: string | null): string | undefined => {
    if (!id) return undefined;
    const tn = id.startsWith("mcp:") ? id.slice(4) : id;
    const key = keyOf.get(tn);
    return (key && actorName.get(key)) || tn;
  };
  const actorOf = (r: OffAuditRow): OffActor => {
    if (r.actorType === "user") {
      const u = r.actorId ? user.get(r.actorId) : undefined;
      return u ? (u.role === "OWNER" ? { type: "owner" } : { type: "manager", name: u.name }) : { type: "unknown" };
    }
    if (r.actorType === "agent") return { type: "agent", name: agentName(r.actorId) };
    if (r.actorType === "system" || r.actorType === "rule") return { type: "site" };
    return { type: "unknown" };
  };
  return offStory({ key: wf.key, enabled: wf.enabled, finishedAt: wf.finishedAt, archivedAt: wf.archivedAt, mergedInto: wf.mergedInto, decision: wf.decision, decidedAt: wf.decidedAt }, rows, actorOf);
}
