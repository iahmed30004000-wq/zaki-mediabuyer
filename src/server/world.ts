/**
 * LANE W3-outage-fix-server — reads the rows `deriveWorldEvents` needs and returns the events of the world NOW (never cached: the page asks every 3 s and an outage must show at once). Four queries at most:
 *   1. the runs that are going (status index) and the ones that moved within the age window (startedAt index narrows it), with their job's graph through the relation;
 *   2. the handoffs of a failing kind that are open / taken, or were completed within the age window;
 *   3. the active systems with the actors that reported each CUT (one join: names for the notes, and the rooms that exist);
 *   4. only when a handoff points at a job none of the runs carried: those jobs' graphs.
 * No customer data is read (no run report / bag / artifacts, no handoff context) and nothing secret.
 * Owned paths: this file, `src/core/world-events.ts`, `tests/world-events.test.ts`.
 */
import { deriveWorldEvents, jobFromGraph, OUTAGE_HANDOFF_KINDS, type WorldEventCut, type WorldEventHandoff, type WorldEventJob, type WorldEventRun, type WorldEventSystem } from "@/core/world-events";
import { noEvents, WORLD_EVENT_MAX_AGE_S, type WorldEvents } from "@/core/world";
import type { NodeStates } from "@/core/workflow";
import { db } from "./db";

/** How far back a run may have started and still be read for its recent steps (a run that is going is read whatever its age). */
const RUN_LOOKBACK_MS = 7 * 24 * 3600 * 1000;
const LIVE = ["queued", "running", "waiting"];

export interface SystemCutRow {
  key: string;
  name: string;
  actorKey: string | null;
  actorName: string | null;
}

/** `sysRows`: the active systems with who is cut off from each (one row per cut link, or one with no actor) — when the caller has them already (the office's own rows) the join is not asked of the database again. */
export async function loadWorldEvents(now = new Date(), sysRows?: SystemCutRow[]): Promise<WorldEvents> {
  const since = new Date(now.getTime() - WORLD_EVENT_MAX_AGE_S * 1000);
  const [runRows, handoffRows, sysRowsRead] = await Promise.all([
    db.workflowRun.findMany({
      where: { OR: [{ status: { in: LIVE } }, { startedAt: { gte: new Date(now.getTime() - RUN_LOOKBACK_MS) }, updatedAt: { gte: since } }] },
      orderBy: { startedAt: "desc" },
      take: 300,
      select: { id: true, ref: true, status: true, nodeStates: true, workflow: { select: { key: true, assigneeKey: true, graph: true } } },
    }),
    db.handoff.findMany({
      where: { kind: { in: [...OUTAGE_HANDOFF_KINDS] }, nodeId: { not: null }, OR: [{ status: { in: ["open", "claimed"] } }, { status: "done", doneAt: { gte: since } }] },
      orderBy: { createdAt: "asc" },
      take: 300,
      select: { id: true, workflowKey: true, runRef: true, nodeId: true, kind: true, status: true, createdAt: true, doneBy: true, doneAt: true },
    }),
    sysRows ? Promise.resolve(sysRows) : db.$queryRaw<SystemCutRow[]>`SELECT s."key" AS "key", s."name" AS "name", r."actorKey" AS "actorKey", a."name" AS "actorName" FROM "SystemRow" s LEFT JOIN "ActorReach" r ON r."system" = s."key" AND r."state" = 'cut' LEFT JOIN "Actor" a ON a."key" = r."actorKey" WHERE s."active" = true`,
  ]);

  const jobs = new Map<string, WorldEventJob>();
  for (const r of runRows) if (!jobs.has(r.workflow.key)) jobs.set(r.workflow.key, jobFromGraph(r.workflow.key, r.workflow.assigneeKey, r.workflow.graph));
  const missing = [...new Set(handoffRows.map((h) => h.workflowKey))].filter((k) => !jobs.has(k));
  if (missing.length) {
    for (const w of await db.workflow.findMany({ where: { key: { in: missing } }, select: { key: true, assigneeKey: true, graph: true } })) jobs.set(w.key, jobFromGraph(w.key, w.assigneeKey, w.graph));
  }

  const systems = new Map<string, WorldEventSystem>();
  const cut: WorldEventCut[] = [];
  for (const r of sysRowsRead) {
    systems.set(r.key, { key: r.key, name: r.name });
    if (r.actorKey) cut.push({ actorKey: r.actorKey, actorName: r.actorName ?? r.actorKey, system: r.key });
  }
  const runs: WorldEventRun[] = runRows.map((r) => ({ id: r.id, ref: r.ref, job: r.workflow.key, status: r.status, nodeStates: (r.nodeStates as unknown as NodeStates) ?? {} }));
  const handoffs: WorldEventHandoff[] = handoffRows.map((h) => ({ id: h.id, job: h.workflowKey, runRef: h.runRef, nodeId: h.nodeId, kind: h.kind, status: h.status, createdAt: h.createdAt, doneBy: h.doneBy, doneAt: h.doneAt }));
  if (!systems.size) return noEvents();
  return deriveWorldEvents({ now, systems: [...systems.values()], jobs: [...jobs.values()], runs, handoffs, cut });
}
