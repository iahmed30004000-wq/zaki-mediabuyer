/**
 * THE OFFICE, the server side (docs/lego/SPEC.md · L5): one query per table (whatever the number of desks), then `buildOffice` (pure) puts them together. What a desk says is what the site saw.
 */
import { buildOffice, type OfficeView } from "@/core/office";
import { isDemo } from "@/core/readiness";
import { GraphSchema, type WfGraph } from "@/core/workflow";
import { STARTER_SYSTEMS } from "@/core/pieces";
import { audit, type Actor } from "./audit";
import { db } from "./db";
import { loadDirectory } from "./directory";

const empty: WfGraph = { nodes: [], edges: [] };

/** The raw rows the office was built from, for a caller that needs the same tables again (the world's snapshot): reading them twice was ~3 of the page's queries (D211). */
export interface OfficeRows {
  actors: { key: string; name: string; preset: string | null; avatarUrl: string | null; logoUrl: string | null; look: unknown }[];
  systems: { key: string; name: string; active: boolean; order: number; icon: string; logoUrl: string | null }[];
  reach: { actorKey: string; system: string; state: string }[];
}

export async function loadOffice(now = new Date()): Promise<OfficeView> {
  return (await loadOfficeWithRows(now)).view;
}

export async function loadOfficeWithRows(now = new Date()): Promise<{ view: OfficeView; rows: OfficeRows | null }> {
  if (isDemo(process.env)) {
    // the demo has the team the code has always known and nothing going on: no invented work
    const dir = await loadDirectory({ includeInactive: true });
    const view = buildOffice({ now, actors: dir.map((e) => ({ key: e.key, name: e.name, kind: e.kind, team: e.team, active: e.active, thinks: e.kind === "agent" && e.key !== "site", preset: null, lastSeenAt: null, deskOrder: null })), systems: Object.fromEntries(STARTER_SYSTEMS.map((s) => [s.key, s.name])), reach: [], runs: [], jobs: [], approvals: [], requests: [], taskAssignees: [] });
    return { view, rows: null };
  }
  const [actors, systems, reach, runs, approvals, requests, tasks, carried] = await Promise.all([
    db.actor.findMany({ orderBy: { key: "asc" } }),
    db.systemRow.findMany({ select: { key: true, name: true, active: true, order: true, icon: true, logoUrl: true } }),
    db.actorReach.findMany(),
    db.workflowRun.findMany({ where: { status: { in: ["queued", "running", "waiting"] } }, orderBy: { startedAt: "desc" }, take: 200 }),
    db.approval.findMany({ where: { status: { in: ["pending", "postponed"] } }, select: { id: true, title: true, workflowKey: true }, take: 200 }),
    db.handoff.findMany({ where: { status: { in: ["open", "claimed"] } }, select: { assignee: true, status: true, claimedBy: true, workflowKey: true, title: true }, take: 300 }),
    db.task.findMany({ where: { status: { not: "done" }, archivedAt: null }, select: { assignee: true }, take: 1000 }),
    db.workflow.findMany({ where: { archivedAt: null, enabled: true, mergedInto: null, finishedAt: null }, select: { key: true, name: true, assigneeKey: true }, orderBy: { number: "asc" }, take: 300 }),
  ]);
  const ids = [...new Set(runs.map((r) => r.workflowId))];
  const keys = [...new Set([...approvals.map((a) => a.workflowKey), ...requests.map((r) => r.workflowKey)].filter((k): k is string => !!k))];
  const jobs = ids.length || keys.length ? await db.workflow.findMany({ where: { OR: [...(ids.length ? [{ id: { in: ids } }] : []), ...(keys.length ? [{ key: { in: keys } }] : [])] } }) : [];
  const view = buildOffice({
    now,
    actors: actors.map((a) => ({ key: a.key, name: a.name, kind: a.kind === "agent" ? "agent" : "person", team: a.team, active: a.active, thinks: a.thinks, preset: a.preset, lastSeenAt: a.lastSeenAt, deskOrder: a.deskOrder })),
    systems: Object.fromEntries(systems.map((s) => [s.key, s.name])),
    reach: reach.map((r) => ({ actorKey: r.actorKey, system: r.system, state: r.state, note: r.note, checkedAt: r.checkedAt })),
    runs: runs.map((r) => ({ id: r.id, workflowId: r.workflowId, status: r.status, startedAt: r.startedAt, nodeStates: (r.nodeStates as never) ?? {}, doneBy: r.doneBy })),
    jobs: jobs.map((j) => ({ id: j.id, key: j.key, name: j.name, assigneeKey: j.assigneeKey, graph: GraphSchema.safeParse(j.graph).data ?? empty })),
    approvals: approvals.map((a) => ({ id: a.id, title: a.title, workflowKey: a.workflowKey })),
    requests: requests.map((q) => ({ assignee: q.assignee, status: q.status, claimedBy: q.claimedBy, workflowKey: q.workflowKey, title: q.title })),
    taskAssignees: tasks.map((t) => t.assignee),
    carried: carried.map((j) => ({ key: j.key, name: j.name, assigneeKey: j.assigneeKey })),
  });
  return { view, rows: { actors, systems, reach } };
}

export class DeskOrderRefused extends Error {}

/**
 * The owner's order of desks (L6): each listed desk gets its place (0, 1, 2 …) and the others keep theirs after them; the agents are picked in this order when a piece has no doer (`bestActor`). A key that is not in the
 * directory refuses the whole order (nothing is written). Never changes who is who: only `deskOrder`.
 */
export async function setDeskOrder(keys: readonly string[], actor: Actor): Promise<{ saved: number }> {
  const unique = [...new Set(keys)];
  if (!unique.length || unique.length > 500) throw new DeskOrderRefused("ابعت ترتيب المكاتب");
  const rows = await db.actor.findMany({ where: { key: { in: unique } }, select: { key: true } });
  const known = new Set(rows.map((r) => r.key));
  const unknown = unique.filter((k) => !known.has(k));
  if (unknown.length) throw new DeskOrderRefused(`مكاتب مش موجودة: ${unknown.slice(0, 5).join("، ")}`);
  await db.$transaction(async (tx) => {
    for (const [i, key] of unique.entries()) await tx.actor.update({ where: { key }, data: { deskOrder: i } });
  });
  await audit(actor, "team.desk_order", { type: "actor", id: "desks" }, { after: { count: unique.length } });
  return { saved: unique.length };
}
