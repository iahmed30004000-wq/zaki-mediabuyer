/**
 * THE WATCHDOG (docs/rebuild-v6/01-model.md §5 · §6). Once a minute, inside the worker: take a snapshot of the jobs, the runs that matter, the open
 * requests and the owner's decisions, ask `watchPlan` (pure, src/core/watch-plan.ts) what is due, and carry it out. This is the site's one clock: it
 * asks for the runs of the jobs it wakes (`wake = site | site_run`), writes «فاتت» for a slot nothing answered, closes a run that went silent as
 * «انقطعت», and says so — one `Notification` row per event, through `emit` (sending is the dispatcher's, from P7).
 *
 * Every action is a conditional write on the state it saw, so a second worker, a restart or two passes at once cannot do anything twice; the pass itself
 * runs under an advisory lock so only one worker plans at a time, and there is no row per minute (N-14): the only thing written when nothing is due is
 * the heartbeat (`Setting watchdog.tick`, one row, updated in place).
 */
import { runDays } from "@/core/week";
import { WATCH_LOOKBACK_H, countActions, watchFloor, watchPlan, type WatchAction, type WatchSnapshot } from "@/core/watch-plan";
import { slotRef } from "@/core/slot-for";
import { queueAssignee } from "@/core/handoff";
import { WATCHDOG_SINCE_KEY, WATCHDOG_TICK_KEY } from "@/core/health";
import { waitsOnOwner } from "@/core/owner-wait";
import { GraphSchema, type NodeStates } from "@/core/workflow";
import type { Prisma } from "@prisma/client";
import { audit, type Actor } from "@/server/audit";
import { db } from "@/server/db";
import { emit } from "@/server/events";
import { endApprovalWithRun } from "@/server/approval-end";
import { HandoffRefused, createHandoff, expireHandoff } from "@/server/handoffs";
import { RecipeRefused, runRecipe } from "@/server/recipes";
import { ExecRefused, executeWorkflow, realDeps } from "@/server/step-exec";
import { isEngineJob, queueEngineRun } from "@/server/engine";
import { logRun } from "@/server/workflows";
import { isDraftGraph, unlinkedNotice } from "@/core/alert-digest";
import { effectiveWake, modeOf } from "@/core/job-mode";
import { loadAgentLinks } from "@/server/agent-link";
import { createNotification } from "@/server/notify";
import { logAskTitle } from "@/server/log-rule";
import { silenceOf } from "@/core/task-window";
import { loadSilenceRule } from "@/server/task-window";

export { watchPlan };

export { WATCHDOG_SINCE_KEY, WATCHDOG_TICK_KEY };

const ACTOR: Actor = { type: "system", id: "watchdog" };
/** The tasks the site wakes whatever their old «wake» says: its own engine's, and the ones given to Hermes or n8n. Claude's and Muse's wait for the owner's switch. */
const siteWakes = (w: Parameters<typeof isEngineJob>[0]): boolean => isEngineJob(w) || w.assigneeKey === "hermes" || w.assigneeKey === "n8n";
const clockOf = (v: unknown): Date | null => {
  const at = (v as { at?: unknown } | null)?.at;
  const d = typeof at === "string" ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** The first time the watchdog ever ran: written once, then never moved — so nothing before it is ever «فات». */
async function readSince(now: Date): Promise<Date> {
  const row = await db.setting.findUnique({ where: { key: WATCHDOG_SINCE_KEY } });
  const at = clockOf(row?.value);
  if (at) return at;
  await db.setting.upsert({ where: { key: WATCHDOG_SINCE_KEY }, create: { key: WATCHDOG_SINCE_KEY, value: { at: now.toISOString() } }, update: {} });
  return now;
}

/** What the plan needs, in a fixed number of queries: the jobs, the runs that matter, the open requests, the decisions that ran out. */
export async function loadSnapshot(now: Date): Promise<WatchSnapshot> {
  const since = await readSince(now);
  // v7 · step 2: the silence limit of each task follows its length (the stored measured one, or the typed one) — read from the task row, no query per task; the rule is one setting
  const rule = await loadSilenceRule();
  const wfs = await db.workflow.findMany({ where: { archivedAt: null } });
  const ids = new Map(wfs.map((w) => [w.id, w.key]));
  const recent = new Date(now.getTime() - (WATCH_LOOKBACK_H + 2) * 3_600_000);
  const onceIds = wfs.filter((w) => w.kind === "once" && !w.finishedAt && w.enabled).map((w) => w.id);
  const floor = new Date(watchFloor(since, now));
  const [live, ancient, ranOnce, handoffs, approvals] = await Promise.all([
    db.workflowRun.findMany({ where: { workflowId: { in: [...ids.keys()] }, OR: [{ status: { in: ["queued", "running", "waiting"] }, updatedAt: { gte: floor } }, { startedAt: { gte: recent } }, { scheduledFor: { gte: recent } }] }, orderBy: { startedAt: "desc" }, take: 2000 }),
    // a run still `running` that nobody has written to since before the floor: the plan closes it quietly, so it does not stay «شغّالة» for ever
    db.workflowRun.findMany({ where: { workflowId: { in: [...ids.keys()] }, status: "running", updatedAt: { lt: floor } }, orderBy: { startedAt: "desc" }, take: 200 }),
    onceIds.length ? db.workflowRun.findMany({ where: { workflowId: { in: onceIds }, status: "ok" }, take: 200 }) : Promise.resolve([]),
    db.handoff.findMany({ where: { status: { in: ["open", "claimed"] } }, take: 500 }),
    db.approval.findMany({ where: { status: { in: ["pending", "postponed"] }, expiresAt: { lte: now } }, take: 200 }),
  ]);
  // T4: which agents are connected (one read for all of them), so a job of an agent that never was is not «فاتت» a slot at a time
  const links = await loadAgentLinks(wfs.filter((w) => w.enabled && !w.finishedAt && !w.mergedInto && !isEngineJob(w) && w.wake !== "site_run" && !w.recipe && w.assigneeKey).map((w) => w.assigneeKey!));
  const toldRows = [...links.values()].some((l) => !l.linked) ? await db.notification.findMany({ where: { audience: "owner", key: { startsWith: "agent.unlinked:" } }, select: { key: true } }) : [];
  const seen = new Set<string>();
  const graphs = new Map(wfs.map((w) => [w.id, GraphSchema.safeParse(w.graph)]));
  const runs = [...live, ...ancient, ...ranOnce]
    .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), ids.has(r.workflowId))))
    .map((r) => {
      // T6 · D157: a run that waits on the owner's approval is not «واقفة» (src/core/owner-wait.ts) — the drawing the run began with is the job's own, which is what is read here
      const g = graphs.get(r.workflowId);
      const owner = r.status === "waiting" && waitsOnOwner({ status: r.status, nodeStates: (r.nodeStates as unknown as NodeStates) ?? {} }, g?.success ? g.data : null);
      return { id: r.id, jobKey: ids.get(r.workflowId)!, ref: r.ref, status: r.status, trigger: r.trigger, scheduledFor: r.scheduledFor, startedAt: r.startedAt, heartbeatAt: r.heartbeatAt, updatedAt: r.updatedAt, ...(owner ? { waitsOnOwner: true } : {}) };
    });
  return {
    since,
    toldUnlinked: toldRows.map((r) => (r.key ?? "").slice("agent.unlinked:".length)),
    jobs: wfs.map((w) => ({ key: w.key, kind: w.kind, schedule: w.schedule, runsAt: w.runsAt, endsAt: w.endsAt, graceMin: w.graceMin, enabled: w.enabled, archivedAt: w.archivedAt, finishedAt: w.finishedAt, mergedInto: w.mergedInto, permission: w.permission, wake: effectiveWake(w.wake === "self" && siteWakes(w) ? "site" : w.wake, w.mode), maxRunMin: silenceOf(w, rule).min, createdAt: w.createdAt, scheduleChangedAt: w.scheduleChangedAt, weekdays: runDays(w.week), assigneeKey: w.assigneeKey, draft: isDraftGraph(w.graph as { nodes?: { type?: string; label?: string }[] } | null), agentLinked: w.assigneeKey && links.get(w.assigneeKey)?.linked === false ? false : true, expectedMin: w.expectedMin })),
    runs,
    handoffs: handoffs.map((h) => ({ id: h.id, workflowKey: h.workflowKey, runRef: h.runRef, status: h.status, expiresAt: h.expiresAt, leaseUntil: h.leaseUntil, kind: h.kind })),
    approvals: approvals.map((a) => ({ id: a.id, status: a.status, expiresAt: a.expiresAt, postponedUntil: a.postponedUntil })),
  };
}

export interface WatchResult {
  /** how many of each kind were carried out */
  applied: Record<string, number>;
  /** actions that found nothing left to do (somebody else did it first) or that were refused */
  skipped: number;
  errors: string[];
}

const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

async function whoIs(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  const a = await db.actor.findUnique({ where: { key } });
  return a?.name ?? key;
}

type Wf = NonNullable<Awaited<ReturnType<typeof db.workflow.findUnique>>>;

/** A run the site writes as ended without the agent's word (missed · lost): through `logRun`, the one writer of runs. */
async function writeMissed(wf: Wf, slot: Date, now: Date) {
  const ref = slotRef(slot);
  return logRun(
    { job: wf.key, ref, status: "missed", trigger: "schedule", started_at: slot.toISOString(), scheduled_for: slot.toISOString(), summary: "فاتت: ما وصل أي تسجيل" },
    ACTOR,
    "worker",
    now,
    { site: true, endReason: "missed" },
  );
}

/** Carries out the plan. Each action is attempted alone: a failure of one is told and the rest still go. */
export async function applyWatch(actions: readonly WatchAction[], now: Date): Promise<WatchResult> {
  const res: WatchResult = { applied: {}, skipped: 0, errors: [] };
  const done = (type: string) => (res.applied[type] = (res.applied[type] ?? 0) + 1);
  const skip = () => void res.skipped++;
  // the silence rule is one setting: read once for the whole pass (the worker has no request scope to cache it), and only when a run is to be lost
  let rulePromise: ReturnType<typeof loadSilenceRule> | null = null;
  const silenceRule = () => (rulePromise ??= loadSilenceRule());

  for (const a of actions) {
    try {
      switch (a.type) {
        case "fire": {
          const wf = await db.workflow.findUnique({ where: { key: a.jobKey } });
          // a task whose doer is the site is the site's to wake, whatever its old «wake» said
          if (!wf || !wf.enabled || wf.archivedAt || (wf.wake === "self" && !siteWakes(wf) && modeOf(wf.mode) !== "executor")) { skip(); continue; }
          const slot = new Date(a.slot);
          const ref = slotRef(slot);
          if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref } }, select: { id: true } })) { skip(); continue; }
          if (wf.wake === "site_run" && wf.recipe) {
            // one of the site's own recipes: it carries it out itself (read · compare · tell), with the slot's own ref, so the run answers the slot and nothing is asked of an agent
            const r = await runRecipe(wf.key, ACTOR, undefined, { ref, scheduledFor: slot, trigger: "schedule", now });
            await audit(ACTOR, "workflow.scheduled", { type: "workflow", id: wf.key }, { after: { slot: a.slot, how: "recipe", status: r.status } });
            done("fire");
            break;
          }
          // LEGO · L14: a chain of pieces is driven by the site when the clock asks — it runs the pieces it can and hands the rest to their doers (a job of old steps keeps its old way)
          // T4 · D145: a job in «منفّذ» mode is run by the site whatever its steps are made of (a job of old steps runs the ones the site may and hands the rest over)
          if (wf.wake === "site_run" || (modeOf(wf.mode) === "executor" && !wf.recipe) || (wf.wake === "site" && !wf.recipe && (wf.graph as { nodes?: { piece?: string }[] } | null)?.nodes?.some((n) => !!n.piece))) {
            try {
              const r = await executeWorkflow(wf.key, ACTOR, realDeps(), { ref, scheduledFor: slot, trigger: "schedule" });
              await audit(ACTOR, "workflow.scheduled", { type: "workflow", id: wf.key }, { after: { slot: a.slot, how: "site", status: r.status } });
              done("fire");
              break;
            } catch (e) {
              // no step the site may run: it asks the agent instead, the same as a press of «شغّلها هلأ». Anything else is just said.
              if (!(e instanceof ExecRefused && e.status === 400)) throw e;
            }
          }
          // A16: the site carries this one out itself — a queued run for the engine, nothing asked of an agent
          if (isEngineJob(wf)) {
            await queueEngineRun(wf.key, ref, { trigger: "schedule", scheduledFor: slot }, now);
            await audit(ACTOR, "workflow.scheduled", { type: "workflow", id: wf.key }, { after: { slot: a.slot, how: "engine" } });
            done("fire");
            break;
          }
          const h = await createHandoff({ workflow: wf.key, kind: "manual_run", title: `شغّل «${wf.name}» — موعدها ${hhmm(slot)}`.slice(0, 160), run_ref: ref, assignee: queueAssignee(wf.assigneeKey) }, ACTOR, now, { scheduledFor: slot, trigger: "schedule" });
          await audit(ACTOR, "workflow.scheduled", { type: "workflow", id: wf.key }, { after: { slot: a.slot, how: "agent", handoff: h.handoff.id } });
          done("fire");
          break;
        }
        case "ask_log": {
          // D216: nobody logged this slot by the time it was expected: the doer is asked, once per slot (the request holds a queued run under the slot's ref, so a second pass finds it and does nothing)
          const wf = await db.workflow.findUnique({ where: { key: a.jobKey } });
          if (!wf || !wf.enabled || wf.archivedAt || !wf.assigneeKey) { skip(); continue; }
          const slot = new Date(a.slot);
          const ref = slotRef(slot);
          if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref } }, select: { id: true } })) { skip(); continue; }
          const title = logAskTitle(wf.name, hhmm(slot));
          const h = await createHandoff({ workflow: wf.key, kind: "manual_run", title, run_ref: ref, assignee: queueAssignee(wf.assigneeKey) }, ACTOR, now, { scheduledFor: slot, trigger: "schedule", expiresFrom: now });
          await createNotification({ urgency: "orange", audience: wf.assigneeKey, title, body: `موعدها ${hhmm(slot)} وما وصل تسجيل. سجّلها بـ log_run (ref=${ref}).`, href: `/tasks/${wf.key}`, source: "workflow", key: `log.ask:${wf.key}:${ref}` });
          await audit(ACTOR, "workflow.log_asked", { type: "workflow", id: wf.key }, { after: { slot: a.slot, handoff: h.handoff.id } });
          done("ask_log");
          break;
        }
        case "miss": {
          const wf = await db.workflow.findUnique({ where: { key: a.jobKey } });
          if (!wf) { skip(); continue; }
          const slot = new Date(a.slot);
          if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: slotRef(slot) } }, select: { id: true } })) { skip(); continue; }
          // v7 · 1-A: a doer may have logged this very slot under a reference of its own since the plan was made — then there is nothing to miss
          if (await db.workflowRun.findFirst({ where: { workflowId: wf.id, scheduledFor: slot }, select: { id: true } })) { skip(); continue; }
          const r = await writeMissed(wf, slot, now);
          await audit(ACTOR, "workflow.missed", { type: "workflow", id: wf.key }, { after: { slot: a.slot, run: r.run.id } });
          await emit({ kind: "run.missed", runId: r.run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: slot, who: await whoIs(wf.assigneeKey) }, wf.notifyOn);
          done("miss");
          break;
        }
        case "lose": {
          const run = await db.workflowRun.findUnique({ where: { id: a.runId } });
          const wf = run ? await db.workflow.findFirst({ where: { id: run.workflowId } }) : null;
          if (!run || !wf) { skip(); continue; }
          // (the same limit the plan used: the task's own — typed, or following its length — not the one column)
          const cut = new Date(now.getTime() - silenceOf(wf, await silenceRule()).min * 60_000);
          // a job the site itself runs has nobody to wait for: it failed; one an agent runs is «انقطعت»
          const lost = wf.wake !== "site_run";
          // a quiet burial (a run from before the floor) ends where its news stopped, not today
          const endedAt = a.quiet ? (run.heartbeatAt ?? run.startedAt) : now;
          const r = await db.workflowRun.updateMany({
            where: { id: run.id, status: "running", OR: [{ heartbeatAt: { lt: cut } }, { heartbeatAt: null, startedAt: { lt: cut } }] },
            data: { status: lost ? "lost" : "failed", endReason: lost ? "lost" : "error", finishedAt: endedAt },
          });
          if (!r.count) { skip(); continue; }
          const who = (await whoIs(run.doneBy ?? wf.assigneeKey)) ?? "المنفّذ";
          const states = ((run.nodeStates as unknown as NodeStates) ?? {}) as NodeStates;
          const next: NodeStates = { ...states };
          for (const [id, s] of Object.entries(states)) if (s.status === "running") next[id] = { ...s, status: "failed", at: endedAt.toISOString(), endedAt: endedAt.toISOString(), error: `انقطع الخبر من ${who}`, inferred: true };
          if (JSON.stringify(next) !== JSON.stringify(states)) await db.workflowRun.update({ where: { id: run.id }, data: { nodeStates: next as unknown as Prisma.InputJsonValue } });
          const minutes = Math.round((now.getTime() - (run.heartbeatAt ?? run.startedAt).getTime()) / 60_000);
          await audit(ACTOR, "workflow.lost", { type: "workflow_run", id: run.id }, { after: { job: wf.key, minutes, ...(a.quiet ? { quiet: true } : {}) } });
          // nothing is told about the past: a run closed from before the floor is written down, not announced
          if (a.quiet) { done("lose"); break; }
          await emit({ kind: lost ? "run.lost" : "run.failed", runId: run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: run.scheduledFor, minutes, who, detail: lost ? null : `انقطع الخبر من ${who}` }, wf.notifyOn);
          done("lose");
          break;
        }
        case "reopen_handoff": {
          const h = await db.handoff.findUnique({ where: { id: a.id } });
          if (!h) { skip(); continue; }
          const wf = await db.workflow.findUnique({ where: { key: h.workflowKey } });
          const r = await db.handoff.updateMany({
            where: { id: a.id, status: "claimed", leaseUntil: { lte: now } },
            // taken by one that went quiet: open again, and a new taker has the grace to come
            data: { status: "open", claimedBy: null, claimedAt: null, claimNonce: null, leaseUntil: null, expiresAt: new Date(now.getTime() + (wf?.graceMin ?? 15) * 60_000) },
          });
          if (!r.count) { skip(); continue; }
          await audit(ACTOR, "handoff.reopen", { type: "handoff", id: a.id }, { before: { claimedBy: h.claimedBy } });
          done("reopen_handoff");
          break;
        }
        case "expire_handoff": {
          const r = await expireHandoff(a.id, now);
          if (!r.ended) { skip(); continue; }
          if (r.runId && r.jobKey) {
            const wf = await db.workflow.findUnique({ where: { key: r.jobKey } });
            const run = await db.workflowRun.findUnique({ where: { id: r.runId } });
            if (wf && run) await emit({ kind: "run.missed", runId: run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: run.scheduledFor, who: await whoIs(wf.assigneeKey) }, wf.notifyOn);
          }
          done("expire_handoff");
          break;
        }
        case "close_handoff": {
          const r = await db.handoff.updateMany({ where: { id: a.id, status: { in: ["open", "claimed"] } }, data: { status: "done", doneBy: "auto", doneAt: now, resultNote: "انتهى التشغيل" } });
          if (!r.count) { skip(); continue; }
          done("close_handoff");
          break;
        }
        case "finish_job": {
          const r = await db.workflow.updateMany({ where: { key: a.jobKey, finishedAt: null }, data: { finishedAt: now } });
          if (!r.count) { skip(); continue; }
          await audit(ACTOR, "workflow.finished", { type: "workflow", id: a.jobKey });
          done("finish_job");
          break;
        }
        case "expire_approval": {
          // v7 · 1-B: the SAME function the pages call — a request and the run it held end together, and twice is safe
          const r = await endApprovalWithRun(a.id, "time", now, ACTOR, { sweep: true });
          if (r !== "ended") { skip(); continue; }
          done("expire_approval");
          break;
        }
        case "unlinked": {
          // ONE notice about the agent, ever (the key is the agent's): not one per job, not one per slot
          const actor = await db.actor.findUnique({ where: { key: a.agentKey } });
          if (!actor) { skip(); continue; }
          const link = (await loadAgentLinks([a.agentKey])).get(a.agentKey);
          if (!link || link.linked) { skip(); continue; }
          const n = unlinkedNotice({ key: actor.key, name: actor.name }, link.why, a.jobs);
          const r = await createNotification({ urgency: n.urgency, audience: "owner", title: n.title, body: n.body, href: n.href, source: "workflow", key: n.key, kind: n.kind });
          if (!r.created) { skip(); continue; }
          await audit(ACTOR, "agent.unlinked", { type: "actor", id: actor.key }, { after: { why: link.why, jobs: a.jobs } });
          done("unlinked");
          break;
        }
        case "owner_wait": {
          // T6 · D157: the owner is the one who has to press — told once per run as «بانتظار قرارك», and only ever inside the hourly digest
          const run = await db.workflowRun.findUnique({ where: { id: a.runId } });
          const wf = run ? await db.workflow.findFirst({ where: { id: run.workflowId } }) : null;
          if (!run || !wf || run.status !== "waiting") { skip(); continue; }
          const e = await emit({ kind: "run.owner_wait", runId: run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: run.scheduledFor, minutes: a.minutes, who: null }, wf.notifyOn);
          if (!e.written) { skip(); continue; }
          done("owner_wait");
          break;
        }
        case "stuck": {
          const run = await db.workflowRun.findUnique({ where: { id: a.runId } });
          const wf = run ? await db.workflow.findFirst({ where: { id: run.workflowId } }) : null;
          if (!run || !wf || (run.status !== "waiting" && run.status !== "queued")) { skip(); continue; }
          const e = await emit({ kind: "run.stuck", runId: run.id, jobKey: wf.key, jobName: wf.name, scheduledFor: run.scheduledFor, minutes: a.minutes, queued: run.status === "queued", who: await whoIs(wf.assigneeKey) }, wf.notifyOn);
          // told once per run: a second pass finds the row and counts nothing
          if (!e.written) { skip(); continue; }
          done("stuck");
          break;
        }
      }
    } catch (e) {
      if (e instanceof HandoffRefused || e instanceof ExecRefused || e instanceof RecipeRefused) skip();
      else res.errors.push(`${a.type}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
    }
  }
  return res;
}

export interface WatchdogPass {
  locked: boolean;
  planned: Record<string, number>;
  applied: Record<string, number>;
  skipped: number;
  errors: string[];
}

/**
 * One pass of the watchdog. Under `pg_try_advisory_xact_lock`: while another worker holds it, this pass does nothing (it is not an error). The lock is the
 * transaction kind on purpose — the pool hands every query a connection of its own, and a lock tied to a session could be left held by one of them.
 * Writes the heartbeat (`watchdog.tick`) and nothing else when nothing is due.
 */
export async function runWatchdog(now = new Date()): Promise<WatchdogPass> {
  const pass = await db.$transaction(
    async (tx) => {
      const got = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('watchdog')) AS ok`;
      if (!got[0]?.ok) return null;
      const snapshot = await loadSnapshot(now);
      const plan = watchPlan(snapshot, now);
      const r = plan.length ? await applyWatch(plan, now) : ({ applied: {}, skipped: 0, errors: [] } as WatchResult);
      return { planned: countActions(plan), ...r };
    },
    { timeout: 55_000, maxWait: 5_000 },
  );
  const out: WatchdogPass = pass ? { locked: false, ...pass } : { locked: true, planned: {}, applied: {}, skipped: 0, errors: [] };
  const value = { at: now.toISOString(), ...(out.locked ? { locked: true } : { planned: out.planned, applied: out.applied, ...(out.errors.length ? { errors: out.errors.length } : {}) }) };
  await db.setting.upsert({ where: { key: WATCHDOG_TICK_KEY }, create: { key: WATCHDOG_TICK_KEY, value }, update: { value } });
  return out;
}
