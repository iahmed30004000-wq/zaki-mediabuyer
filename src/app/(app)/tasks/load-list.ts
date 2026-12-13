import { nodeStatesFor, runTextFor } from "@/core/run-access";
import type { TasksAdapterInput } from "@/lego/adapter-tasks";
import { isDemo } from "@/core/readiness";
import { readJobs } from "@/lib/tasks-view";
import type { NodeStates } from "@/core/workflow";
import type { ViewRun } from "@/core/tasks-view";
import { currentCaller } from "@/server/auth";
import { db } from "@/server/db";
import { rowDecisions } from "@/server/inbox";
import { directoryNames, loadDirectory } from "@/server/directory";
import { loadPieceCatalog } from "@/server/lego";

const HOUR = 3_600_000;
const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

/**
 * What the tasks list reads (LEGO PARITY · P3-2): every job that is not put away, the run each card shows — the ones that are going or stopped in the last day, and the LATEST run of every job (so a card never says
 * «ما اشتغلت لسا» about a job that did run last week) — who is on the team, and what each agent reported about each system. A fixed number of queries whatever the number of jobs. The demo has the seeded jobs and no run.
 */
export async function loadTasksInput(now = new Date(), only?: string, country: string | null = null): Promise<TasksAdapterInput & { demo: boolean }> {
  const [all, directory, names, catalog] = await Promise.all([readJobs({ country: only ? null : country }), loadDirectory({ includeInactive: true }), directoryNames().catch(() => ({}) as Record<string, string>), loadPieceCatalog()]);
  // one job (the page of a task) or all of them (the list)
  const jobs = only ? all.jobs.filter((j) => j.key === only) : all.jobs;
  const ids = only ? new Map([...all.ids].filter(([, key]) => key === only)) : all.ids;
  const demo = all.demo;
  const systems = catalog.systems.filter((s) => s.active).map((s) => ({ key: s.key, name: s.name, icon: s.icon, capabilities: s.capabilities }));
  const doerActors = catalog.actors.map((a) => ({ key: a.key, kind: a.kind, active: true, thinks: a.thinks, deskOrder: a.deskOrder }));
  if (demo || isDemo(process.env)) return { jobs, runs: [], now: null, names, actors: directory, reach: [], systems, doerActors, at: now, demo: true };
  // v7 · 1-B: the decision is on the row — read from the same one read of the open requests the list and the red number use
  const me = await currentCaller();
  const since = new Date(now.getTime() - 24 * HOUR);
  const [going, latest, reach, requests, decisions] = await Promise.all([
    db.workflowRun.findMany({ where: { OR: [{ status: { in: ["queued", "running", "waiting"] } }, { startedAt: { gte: since } }], ...(only ? { workflowId: { in: [...ids.keys()] } } : {}) }, orderBy: { startedAt: "desc" }, take: 800 }),
    db.workflowRun.findMany({ where: only ? { workflowId: { in: [...ids.keys()] } } : {}, distinct: ["workflowId"], orderBy: [{ workflowId: "asc" }, { startedAt: "desc" }], take: 600 }),
    db.actorReach.findMany({ select: { actorKey: true, system: true, state: true, note: true, checkedAt: true } }),
    db.handoff.findMany({ where: { status: { in: ["open", "claimed"] }, runRef: { not: null } }, select: { workflowKey: true, runRef: true, assignee: true } }),
    // v7 · 1-B: read beside the others, not after them
    me ? rowDecisions(me).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  const open = new Map(requests.map((h) => [`${h.workflowKey}:${h.runRef}`, h.assignee]));
  const seen = new Set<string>();
  const runs: ViewRun[] = [];
  for (const r of [...going, ...latest]) {
    const key = ids.get(r.workflowId);
    if (!key || seen.has(r.id)) continue;
    seen.add(r.id);
    runs.push({
      id: r.id,
      jobKey: key,
      status: r.status,
      trigger: r.trigger,
      scheduledFor: iso(r.scheduledFor),
      startedAt: r.startedAt.toISOString(),
      heartbeatAt: iso(r.heartbeatAt),
      finishedAt: iso(r.finishedAt),
      endReason: r.endReason,
      summary: runTextFor(me?.role ?? "VIEWER", r.summary),
      doneBy: r.doneBy,
      nodeStates: nodeStatesFor(me?.role ?? "VIEWER", (r.nodeStates as unknown as NodeStates) ?? {}),
      assignee: open.get(`${key}:${r.ref}`) ?? null,
    });
  }
  return { jobs, runs, now: null, names, actors: directory, reach, systems, doerActors, at: now, demo: false, ...(decisions ? { decisions } : {}) };
}
