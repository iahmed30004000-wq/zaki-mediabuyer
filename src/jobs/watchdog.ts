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
import { stoppedForLaptop } from "@/core/stuck-rule";
import { runDays } from "@/core/week";
import { WATCH_LOOKBACK_H, countActions, silentKey, watchFloor, watchPlan, type WatchAction, type WatchSnapshot } from "@/core/watch-plan";
import { HasMap, doersWith, hasSettingOf, isNeed, waitsForLaptop } from "@/core/needs";
import { executorOf } from "@/core/executors";
import { AWAKE_WITHIN_MIN, waitLine, type AsleepHours, type WaitWhy } from "@/core/presence";
import { nextSlotAfter } from "@/core/slot-for";
import { agoWords } from "@/core/bell";
import { slotRef } from "@/core/slot-for";
import { assigneeLabel, queueAssignee } from "@/core/handoff";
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
import { effectiveWake, modeOf, runsBySite } from "@/core/job-mode";
import { loadAgentLinks } from "@/server/agent-link";
import { createNotification } from "@/server/notify";
import { logAskTitle } from "@/server/log-rule";
import { silenceOf } from "@/core/task-window";
import { loadSilenceRule } from "@/server/task-window";
import { loadAsleepHours } from "@/server/presence";
import { getSetting } from "@/server/settings";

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

/**
 * v7 · 3-A: the facts that tell whether a task's doer can answer: for an agent the site hears from, his last word and his marked hours; for a task the routine wakes, whether the connection is cut.
 * v7 · 4-A: a task that needs the laptop's browser while its own doer is not the laptop's waits for THE LAPTOP'S DOER (the agent the owner marked as having it; none marked = nobody has it, it waits).
 */
function waitFacts(w: { assigneeKey: string | null; wake: string; needs: string | null }, links: Awaited<ReturnType<typeof loadAgentLinks>>, asleep: Record<string, AsleepHours>, cut: unknown, has: HasMap) {
  if (waitsForLaptop({ needs: isNeed(w.needs) ? w.needs : null, assigneeKey: w.assigneeKey }, has)) {
    const key = doersWith("laptop_browser", Object.keys(has), has)[0] ?? null;
    const link = key ? links.get(key) : undefined;
    return { needsLaptop: true, agentWait: { lastSeenAt: link?.linked ? link.facts.lastSeenAt : null, hours: key ? (asleep[key] ?? null) : null } };
  }
  const link = w.assigneeKey ? links.get(w.assigneeKey) : undefined;
  const agentWait = link?.linked ? { lastSeenAt: link.facts.lastSeenAt, hours: asleep[link.key] ?? null } : undefined;
  // the routine wakes Claude's tasks the site asks for (wake = site); a refused connection holds exactly those
  const routineCut = !!cut && w.assigneeKey === "claude" && w.wake === "site";
  return { ...(agentWait ? { agentWait } : {}), ...(routineCut ? { routineCut: true } : {}) };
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
    db.workflowRun.findMany({ where: { workflowId: { in: [...ids.keys()] }, OR: [{ status: { in: ["queued", "running", "waiting"] }, updatedAt: { gte: floor } }, { startedAt: { gte: recent } }, { scheduledFor: { gte: recent } }, /* v7 · 3-A: a request that waits for its doer may wait through a whole night: it stays in the snapshot until he is back */ { status: "queued", summary: { startsWith: "مستنية ال" } }, { status: "queued", summary: { startsWith: "بالدور —" } }, { status: "queued", summary: { startsWith: "بالدور ·" } }] }, orderBy: { startedAt: "desc" }, take: 2000 }),
    // a run still `running` that nobody has written to since before the floor: the plan closes it quietly, so it does not stay «شغّالة» for ever
    db.workflowRun.findMany({ where: { workflowId: { in: [...ids.keys()] }, status: "running", updatedAt: { lt: floor } }, orderBy: { startedAt: "desc" }, take: 200 }),
    onceIds.length ? db.workflowRun.findMany({ where: { workflowId: { in: onceIds }, status: "ok" }, take: 200 }) : Promise.resolve([]),
    // newest first: past the limit it is the oldest requests that are left out, never the latest slot
    db.handoff.findMany({ where: { status: { in: ["open", "claimed"] } }, orderBy: { createdAt: "desc" }, take: 500 }),
    db.approval.findMany({ where: { status: { in: ["pending", "postponed"] }, expiresAt: { lte: now } }, take: 200 }),
  ]);
  // T4: which agents are connected (one read for all of them), so a job of an agent that never was is not «فاتت» a slot at a time
  // v7 · 3-A: who is awake — his last word (already read with the link), the hours the owner marked as his sleep, and whether the routine's connection is cut: three settings, no query per task
  const [asleep, cut, hasRaw, actorRows] = await Promise.all([loadAsleepHours(), getSetting("routine.cut"), getSetting("agents.has"), db.actor.findMany({ select: { key: true, concurrency: true } })]);
  const room = new Map(actorRows.map((a) => [a.key, a.concurrency]));
  const has = hasSettingOf(hasRaw);
  const watched = wfs.filter((w) => w.enabled && !w.finishedAt && !w.mergedInto && !isEngineJob(w) && w.wake !== "site_run" && !w.recipe && w.assigneeKey);
  // v7 · 4-A: the laptop's doer is heard from too when some task waits for him (his last word is what the wait reads)
  const watchedKeys = new Set(watched.map((w) => w.key));
  const laptopKeys = watched.some((w) => waitsForLaptop({ needs: isNeed(w.needs) ? w.needs : null, assigneeKey: w.assigneeKey }, has)) ? Object.keys(has).filter((k) => has[k]!.includes("laptop_browser")) : [];
  const links = await loadAgentLinks([...watched.map((w) => w.assigneeKey!), ...laptopKeys]);
  const toldRows = [...links.values()].some((l) => !l.linked) ? await db.notification.findMany({ where: { audience: "owner", key: { startsWith: "agent.unlinked:" } }, select: { key: true } }) : [];
  const silentRows = [...links.values()].some((l) => l.linked && (!l.facts.lastSeenAt || now.getTime() - l.facts.lastSeenAt.getTime() > AWAKE_WITHIN_MIN * 60_000))
    ? await db.notification.findMany({ where: { audience: "owner", key: { startsWith: "agent.silent:" }, createdAt: { gte: new Date(now.getTime() - 14 * 86_400_000) } }, select: { key: true } })
    : [];
  const seen = new Set<string>();
  const graphs = new Map(wfs.map((w) => [w.id, GraphSchema.safeParse(w.graph)]));
  const runs = [...live, ...ancient, ...ranOnce]
    .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), ids.has(r.workflowId))))
    .map((r) => {
      // T6 · D157: a run that waits on the owner's approval is not «واقفة» (src/core/owner-wait.ts) — the drawing the run began with is the job's own, which is what is read here
      const g = graphs.get(r.workflowId);
      const owner = r.status === "waiting" && waitsOnOwner({ status: r.status, nodeStates: (r.nodeStates as unknown as NodeStates) ?? {} }, g?.success ? g.data : null);
      return { id: r.id, jobKey: ids.get(r.workflowId)!, ref: r.ref, status: r.status, trigger: r.trigger, scheduledFor: r.scheduledFor, startedAt: r.startedAt, heartbeatAt: r.heartbeatAt, updatedAt: r.updatedAt, summary: r.summary, ...(owner ? { waitsOnOwner: true } : {}) };
    });
  return {
    since,
    toldUnlinked: toldRows.map((r) => (r.key ?? "").slice("agent.unlinked:".length)),
    toldSilent: silentRows.map((r) => r.key ?? ""),
    jobs: wfs.map((w) => ({ key: w.key, kind: w.kind, schedule: w.schedule, runsAt: w.runsAt, endsAt: w.endsAt, graceMin: w.graceMin, enabled: w.enabled, archivedAt: w.archivedAt, finishedAt: w.finishedAt, mergedInto: w.mergedInto, permission: w.permission, wake: effectiveWake(w.wake === "self" && siteWakes(w) ? "site" : w.wake, w.mode), maxRunMin: silenceOf(w, rule).min, createdAt: w.createdAt, scheduleChangedAt: w.scheduleChangedAt, weekdays: runDays(w.week), assigneeKey: w.assigneeKey, draft: isDraftGraph(w.graph as { nodes?: { type?: string; label?: string }[] } | null), agentLinked: w.assigneeKey && links.get(w.assigneeKey)?.linked === false ? false : true, expectedMin: w.expectedMin, flexible: w.flexible, doerConcurrency: room.get(queueAssignee(w.assigneeKey)) ?? executorOf(queueAssignee(w.assigneeKey))?.concurrency ?? 1, ...(!w.flexible && w.fallbackKey ? { fallbackOnExpiry: true } : {}), ...waitFacts({ assigneeKey: w.assigneeKey, wake: effectiveWake(w.wake === "self" && siteWakes(w) ? "site" : w.wake, w.mode), needs: watchedKeys.has(w.key) ? w.needs : null }, links, asleep, cut, has) })),
    runs,
    handoffs: handoffs.map((h) => ({ id: h.id, workflowKey: h.workflowKey, runRef: h.runRef, status: h.status, expiresAt: h.expiresAt, leaseUntil: h.leaseUntil, kind: h.kind, assignee: h.assignee })),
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

const SKIP_REASON: Record<WaitWhy, string> = {
  agent: "الوكيل ما كان صاحي ولما رجع كان في موعد أحدث",
  asleep: "الوكيل كان نايم ولما رجع كان في موعد أحدث",
  connection: "الاتصال كان مقطوع ولما رجع كان في موعد أحدث",
  laptop: "اللابتوب ما كان شغّال ولما رجع كان في موعد أحدث",
  queue: "المنفّذ كان مشغول ولما فضي كان في موعد أحدث",
};

/** The slot after `slot` of a task, as the plan reads slots (the task's own schedule, days and end). */
const nextOf = (wf: Wf, slot: Date): Date | null => nextSlotAfter({ kind: wf.kind, schedule: wf.schedule, runsAt: wf.runsAt, endsAt: wf.endsAt, graceMin: wf.graceMin, weekdays: runDays(wf.week) }, slot);

/**
 * v7 · 3-A: a request for a doer who cannot answer waits — its end moves to the task's next slot (or nowhere: it waits for its doer), and its run says what it waits on. Conditional on the
 * request still being open, so two passes hold it once.
 */
async function holdRequest(id: string, why: WaitWhy, until: Date | null, now: Date): Promise<boolean> {
  const h = await db.handoff.findUnique({ where: { id }, select: { id: true, workflowKey: true, runRef: true, status: true, assignee: true } });
  if (!h || h.status !== "open") return false;
  const r = await db.handoff.updateMany({ where: { id, status: "open" }, data: { expiresAt: until } });
  if (!r.count) return false;
  if (h.runRef) {
    const wf = await db.workflow.findUnique({ where: { key: h.workflowKey }, select: { id: true } });
    const hours = why === "asleep" ? (await loadAsleepHours())[h.assignee] : undefined;
    if (wf) await db.workflowRun.updateMany({ where: { workflowId: wf.id, ref: h.runRef, status: "queued" }, data: { summary: waitLine(why, { clock: hours?.to ?? null, nextSlot: until ? hhmm(until) : null }) } });
  }
  return true;
}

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
          if (!wf || !wf.enabled || wf.archivedAt || (wf.wake === "self" && !siteWakes(wf) && !runsBySite(modeOf(wf.mode)))) { skip(); continue; }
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
          if (wf.wake === "site_run" || (runsBySite(modeOf(wf.mode)) && !wf.recipe) || (wf.wake === "site" && !wf.recipe && (wf.graph as { nodes?: { piece?: string }[] } | null)?.nodes?.some((n) => !!n.piece))) {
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
          // v7 · 3-B: a run that went silent past its limit while its doer is awake is a stuck step (the rule only counts until the owner turns it on)
          if (lost) {
            await import("@/server/stuck-rule").then((m) => {
              const failedNode = m.stoppedStepOf(next);
              return m.noteStuck({ jobKey: wf.key, nodeId: failedNode?.[0] ?? null, slot: run.scheduledFor?.toISOString() ?? run.ref, cause: "silent", laptop: stoppedForLaptop(next as never), doerKey: run.doneBy ?? wf.assigneeKey, runRef: run.ref, report: { lastError: failedNode?.[1]?.error ?? null }, now });
            }).catch((e) => console.error("stuck rule failed:", e instanceof Error ? e.message : e));
          }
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
            // v7 · 3-B: a request nobody took in time, while its doer was awake, is a stuck step (the doer's awake-ness is read inside the rule)
            const h = await db.handoff.findUnique({ where: { id: a.id }, select: { assignee: true, nodeId: true, runRef: true, scheduledFor: true } });
            if (wf && run && h) await import("@/server/stuck-rule").then((m) => m.noteStuck({ jobKey: wf.key, nodeId: h.nodeId, slot: (h.scheduledFor ?? run.scheduledFor)?.toISOString() ?? run.ref, cause: "untaken", doerKey: h.assignee, runRef: h.runRef, now })).catch((e) => console.error("stuck rule failed:", e instanceof Error ? e.message : e));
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
        case "wait_slot": {
          // v7 · 3-A: the latest slot whose doer was not awake for it: ONE request, held (it waits; it does not run out as «فاتت»)
          const wf = await db.workflow.findUnique({ where: { key: a.jobKey } });
          if (!wf || !wf.enabled || wf.archivedAt || !wf.assigneeKey) { skip(); continue; }
          const slot = new Date(a.slot);
          const ref = slotRef(slot);
          if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref } }, select: { id: true } })) { skip(); continue; }
          if (await db.workflowRun.findFirst({ where: { workflowId: wf.id, scheduledFor: slot }, select: { id: true } })) { skip(); continue; }
          const h = await createHandoff({ workflow: wf.key, kind: "manual_run", title: `شغّل «${wf.name}» — موعدها ${hhmm(slot)}`.slice(0, 160), run_ref: ref, assignee: queueAssignee(wf.assigneeKey) }, ACTOR, now, { scheduledFor: slot, trigger: "schedule", expiresFrom: now });
          const next = nextOf(wf, slot);
          await holdRequest(h.handoff.id, a.why, next ? new Date(next.getTime() + wf.graceMin * 60_000) : null, now);
          await audit(ACTOR, "workflow.waiting", { type: "workflow", id: wf.key }, { after: { slot: a.slot, why: a.why, handoff: h.handoff.id } });
          done("wait_slot");
          break;
        }
        case "skip_slot": {
          // an older slot of a task whose doer was not awake: «انتخطّت», with the reason; no request (a pile of them is what the catch-up must not read)
          const wf = await db.workflow.findUnique({ where: { key: a.jobKey } });
          if (!wf) { skip(); continue; }
          const slot = new Date(a.slot);
          if (await db.workflowRun.findUnique({ where: { workflowId_ref: { workflowId: wf.id, ref: slotRef(slot) } }, select: { id: true } })) { skip(); continue; }
          if (await db.workflowRun.findFirst({ where: { workflowId: wf.id, scheduledFor: slot }, select: { id: true } })) { skip(); continue; }
          await logRun({ job: wf.key, ref: slotRef(slot), status: "skipped", trigger: "schedule", started_at: slot.toISOString(), scheduled_for: slot.toISOString(), summary: `انتخطّت: ${SKIP_REASON[a.why]}` }, ACTOR, "worker", now, { site: true, endReason: "skipped_waiting" });
          done("skip_slot");
          break;
        }
        case "skip_waiting": {
          // a newer slot of the same task is waiting: this older request closes NOW, not when its doer comes back
          const run = await db.workflowRun.findUnique({ where: { id: a.runId } });
          const wf = run ? await db.workflow.findFirst({ where: { id: run.workflowId } }) : null;
          if (!run || !wf || run.status !== "queued") { skip(); continue; }
          // somebody took it a moment ago: it is not a waiting request any more, and it is not ours to close
          const had = await db.handoff.findFirst({ where: { workflowKey: wf.key, runRef: run.ref, status: { in: ["open", "claimed"] } }, select: { status: true } });
          if (had?.status === "claimed") { skip(); continue; }
          const closed = await db.handoff.updateMany({ where: { workflowKey: wf.key, runRef: run.ref, status: "open" }, data: { status: "cancelled", doneBy: "auto", doneAt: now, resultNote: `انتخطّت: ${SKIP_REASON[a.why]}` } });
          if (had && !closed.count) { skip(); continue; }
          await logRun({ job: wf.key, ref: run.ref, status: "skipped", summary: `انتخطّت: ${SKIP_REASON[a.why]}` }, ACTOR, "worker", now, { site: true, endReason: "skipped_waiting" });
          await audit(ACTOR, "workflow.skipped_waiting", { type: "workflow_run", id: run.id }, { after: { job: wf.key, why: a.why, newer: a.newer } });
          done("skip_waiting");
          break;
        }
        case "hold_handoff": {
          if (!(await holdRequest(a.id, a.why, a.until ? new Date(a.until) : null, now))) { skip(); continue; }
          done("hold_handoff");
          break;
        }
        case "release_hold": {
          // the doer is back: the request stops saying it waits, and a request that had no end gets its usual one from now
          const run = await db.workflowRun.findUnique({ where: { id: a.runId } });
          const wf = run ? await db.workflow.findFirst({ where: { id: run.workflowId } }) : null;
          if (!run || !wf || run.status !== "queued") { skip(); continue; }
          const h = await db.handoff.findFirst({ where: { workflowKey: wf.key, runRef: run.ref, status: "open" }, select: { id: true, assignee: true, expiresAt: true } });
          const r = await db.workflowRun.updateMany({ where: { id: run.id, status: "queued" }, data: { summary: `بانتظار ${assigneeLabel(h?.assignee ?? queueAssignee(wf.assigneeKey))}` } });
          if (h && !h.expiresAt) await db.handoff.updateMany({ where: { id: h.id, status: "open", expiresAt: null }, data: { expiresAt: new Date(now.getTime() + wf.graceMin * 60_000) } });
          if (!r.count) { skip(); continue; }
          done("release_hold");
          break;
        }
        case "agent_silent": {
          // ONE notice about the agent for this spell of silence (his last word is the key): not one per slot, not one per task
          const actor = await db.actor.findUnique({ where: { key: a.agentKey } });
          if (!actor) { skip(); continue; }
          const name = actor.name.trim() || actor.key;
          const since = a.since ? agoWords((now.getTime() - Date.parse(a.since)) / 60_000).replace(/^قبل\s*/, "") : null;
          const r = await createNotification({
            urgency: "orange",
            audience: "owner",
            title: `${name} ساكت${since ? ` من ${since}` : ""}`.slice(0, 45),
            body: `${a.jobs === 1 ? "مهمة وحدة" : `${a.jobs} مهمة`} مستنية ${name}. ما بتنكتب «فاتت» ولا بتنعاد وحدة وحدة: أول ما يرجع بينعمل الأحدث بس. التنبيه ما بيتكرر لهالسكوت.`.slice(0, 200),
            href: "/tasks",
            source: "workflow",
            key: silentKey(a.agentKey, a.since),
            kind: "agent.silent",
          });
          if (!r.created) { skip(); continue; }
          await audit(ACTOR, "agent.silent", { type: "actor", id: actor.key }, { after: { jobs: a.jobs, since: a.since } });
          done("agent_silent");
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
