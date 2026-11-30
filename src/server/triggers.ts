/**
 * «لما …» (LEGO · L14): the site starts a job when the event its start piece names happens. `fireEvent` finds the jobs that wait for that event and starts each one — through the site when it can run its pieces itself, else by asking
 * its agent, as a press of «شغّلها هلق» does. The reference of the run is `event:<kind>:<id>`, so the same event is the same run and never starts a job twice. The polls (a task that ended, a number that crossed a limit)
 * run every few minutes in the worker; a goal that fell behind comes from the goals' own hourly pass; a message and a card come from where they arrive.
 */
import { ammanKey } from "@/core/dates";
import { eventMatches, eventOfNode, eventRef, type EventSpec } from "@/core/triggers";
import { parseCond } from "@/core/pieces";
import { GraphSchema } from "@/core/workflow";
import { queueAssignee } from "@/core/handoff";
import { db } from "./db";
import { audit } from "./audit";
import { createHandoff, HandoffRefused } from "./handoffs";
import { driveFromEnv, listNewFiles } from "@/adapters/drive";
import { numberOf } from "./piece-adapters";
import { ExecRefused, executeWorkflow, realDeps } from "./step-exec";

const SITE = { type: "system", id: "triggers" } as const;

export interface Happened {
  kind: string;
  /** what makes it one event (a file, a card, a message, a run, a goal and a day) */
  id: string;
  /** what the trigger's own detail is compared with (a folder, the message text, a task key, a goal key) */
  detail?: string;
  /** start only this job (the one whose number crossed) */
  only?: string;
}

/** Starts every job that waits for this event. Returns the jobs it started (a run that already exists for the event is not started again). */
export async function fireEvent(h: Happened, now = new Date()): Promise<{ started: string[] }> {
  const started: string[] = [];
  const ref = eventRef(h.kind, h.id);
  const jobs = await db.workflow.findMany({ where: { archivedAt: null, enabled: true, kind: "manual" }, take: 500 });
  for (const wf of jobs) {
    if (h.only && wf.key !== h.only) continue;
    const parsed = GraphSchema.safeParse(wf.graph);
    if (!parsed.success) continue;
    const spec = eventOfNode(parsed.data.nodes.find((n) => n.type === "trigger"));
    if (!spec || !eventMatches(spec, h)) continue;
    // a job that waits for the end of itself would start itself for ever
    if (spec.on === "task_ended" && spec.detail === wf.key) continue;
    if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref } }, select: { id: true } })) continue;
    try {
      await startRun(wf, ref, now);
      started.push(wf.key);
      await audit(SITE, "workflow.event", { type: "workflow", id: wf.key }, { after: { kind: h.kind, ref } });
    } catch (e) {
      // a job that is busy, off or refused is told on its own page; one job never stops the others
      if (!(e instanceof ExecRefused) && !(e instanceof HandoffRefused)) console.error("event start failed:", e instanceof Error ? e.message : e);
    }
  }
  return { started };
}

async function startRun(wf: { key: string; name: string; wake: string; assigneeKey: string | null; graph: unknown }, ref: string, now: Date): Promise<void> {
  const pieces = GraphSchema.safeParse(wf.graph).success && (GraphSchema.parse(wf.graph).nodes.some((n) => !!n.piece));
  if (wf.wake === "site_run" || pieces) {
    try {
      await executeWorkflow(wf.key, SITE, realDeps(), { ref, trigger: "event" });
      return;
    } catch (e) {
      // nothing the site may run first: its agent is asked, as for a press of «شغّلها هلق»
      if (!(e instanceof ExecRefused && e.status === 400)) throw e;
    }
  }
  await createHandoff({ workflow: wf.key, kind: "manual_run", title: `شغّل «${wf.name}» — ${ref.startsWith("event:") ? "حصل اللي كانت تنتظره" : ""}`.slice(0, 160), run_ref: ref, assignee: queueAssignee(wf.assigneeKey) }, SITE, now, { trigger: "event" });
}

/** The jobs that wait for an event, with what they wait for. */
async function eventJobs(on: string): Promise<{ key: string; spec: EventSpec }[]> {
  const jobs = await db.workflow.findMany({ where: { archivedAt: null, enabled: true, kind: "manual" }, take: 500 });
  const out: { key: string; spec: EventSpec }[] = [];
  for (const wf of jobs) {
    const g = GraphSchema.safeParse(wf.graph);
    const spec = g.success ? eventOfNode(g.data.nodes.find((n) => n.type === "trigger")) : null;
    if (spec?.on === on) out.push({ key: wf.key, spec });
  }
  return out;
}

/** «لما خلصت مهمة تانية»: the runs that ended in the last half hour. */
export async function pollTaskEnded(now = new Date()): Promise<number> {
  if (!(await eventJobs("task_ended")).length) return 0;
  const runs = await db.workflowRun.findMany({ where: { status: { in: ["ok", "failed"] }, finishedAt: { gte: new Date(now.getTime() - 30 * 60_000) } }, include: { workflow: { select: { key: true } } }, take: 200 });
  let n = 0;
  for (const r of runs) n += (await fireEvent({ kind: "task_ended", id: r.id, detail: r.workflow.key }, now)).started.length;
  return n;
}

/** «لما وصل ملف جديد»: the files that arrived in the folder the job watches in the last 35 minutes (the poll runs every 5; a file is one event, so the overlap starts nothing twice). No link made → nothing is read. */
export async function pollFiles(now = new Date()): Promise<number> {
  const jobs = await eventJobs("file_new");
  if (!jobs.length) return 0;
  const o = driveFromEnv();
  if (!o) return 0;
  let n = 0;
  for (const { key, spec } of jobs) {
    const label = spec.detail ?? "";
    const row = await db.systemObject.findFirst({ where: { system: "drive", capability: "watch", label, active: true } });
    if (!row?.ref) continue;
    const files = await listNewFiles(o, row.ref, new Date(now.getTime() - 35 * 60_000)).catch(() => []);
    for (const f of files) n += (await fireEvent({ kind: "file_new", id: f.id, detail: label, only: key }, now)).started.length;
  }
  return n;
}

const cmp = (op: ">" | "<", a: number, b: number) => (op === ">" ? a > b : a < b);

/** «لما رقم عدّى حد»: the condition is read against today's number; once a day at most for a job (its reference carries the day). Missing numbers never fire. */
export async function pollNumbers(now = new Date()): Promise<number> {
  const day = ammanKey(now);
  let n = 0;
  for (const { key, spec } of await eventJobs("number_crossed")) {
    const c = parseCond(spec.detail ?? "");
    if (!c || c.kind !== "metric" || !("num" in c.value)) continue;
    const metric = c.source === "counter" ? `counter:${c.key}` : c.key;
    const v = await numberOf(metric, day, day, now).catch(() => null);
    if (v === null || !cmp(c.op, v, c.value.num)) continue;
    n += (await fireEvent({ kind: "number_crossed", id: `${key}:${day}`, only: key }, now)).started.length;
  }
  return n;
}
