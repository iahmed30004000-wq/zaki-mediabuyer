/**
 * THE WATCHDOG'S BRAIN — pure (docs/rebuild-v6/01-model.md §5 · §6). The site is the clock: once a minute the worker hands this a snapshot
 * (the jobs, the runs that matter, the open requests, the approvals) and gets back the actions to take. Nothing here reads a database or a
 * clock but the `now` it is given, so every rule can be tested by hand.
 *
 *   fire             wake = site / site_run and the slot came: ask for the run (a run `queued` + a request for the one who carries it out)
 *   ask_log          D216 · a doer on its own clock (Muse) left the slot unlogged past the task's expected minutes (30 by default): a request to log it, once per slot
 *   miss             the slot is older than graceMin and nothing answered it: a run `missed`
 *   lose             a run `running` whose last word is older than maxRunMin: `lost` (one from before the floor is closed quietly — see below)
 *   stuck            waiting more than 30 minutes, or queued past graceMin: a notification, once per run
 *   owner_wait       waiting more than 30 minutes on the OWNER's approval: «بانتظار قرارك», a notice that only goes out in the hourly digest — never as «واقفة»
 *   reopen_handoff   somebody took a request and went silent past its lease: it is open again
 *   expire_handoff   nobody took it by its end: it ends, and the run it held up is missed
 *   close_handoff    the run it was for already ended: nothing left to ask
 *   finish_job       a one-off that ran, or a window that ended: finished
 *   expire_approval  a request for the owner that ran out
 *   unlinked         a job's agent is not connected: ONE notice about the agent (never one per slot) — and nothing else is expected of its jobs
 *   wait_slot        v7 · 3-A: a slot whose doer was not awake for it (silent · asleep) or whose connection is cut: ONE request for the latest such slot, which waits («مستنية الوكيل» / «مستنية الاتصال»)
 *   skip_slot        the older such slots: a run «انتخطّت», with the reason, and no request (nothing piles up)
 *   skip_waiting     a waiting request when a newer slot of the same task opens: it closes as «انتخطّت» at once, not when the doer is back
 *   hold_handoff     a waiting request about to run out: it does not (a request for a doer who cannot answer is not «فاتت»); it names its end — the task's next slot, else it waits for its doer
 *   release_hold     the doer is back: the request stops saying it waits
 *   agent_silent     ONE notice about a silent agent (never one per slot)
 *
 * A DRAFT (every step «ناقص») is not watched at all, and neither are the slots of a job whose agent is not connected (T4 · D137, src/core/alert-digest.ts).
 *
 * No storm out of the past: the slots counted for a job start at the newest of «the first time the watchdog ever ran» (`since`), the day the job
 * was made, the day its schedule last changed — and never more than the last 6 hours. The same goes for the runs: a run whose last word is older than
 * that (a zombie from before the watchdog, or from a long outage) is not «lost» or «stuck» now — nothing is told about the past.
 */
import { isRunKind } from "./executors";
import { queueAssignee } from "./handoff";
import { AWAKE_WITHIN_MIN, waitWhy, waitingSummary, type AsleepHours, type WaitWhy } from "./presence";
import { jobSlots, nextSlotAfter, slotOfRun, type SlotJob } from "./slot-for";

export const WATCH_LOOKBACK_H = 6;
/** A run waiting on somebody for longer than this is «stuck» (a notification, once). */
export const STUCK_WAITING_MIN = 30;

/** D216 · a task whose doer works on its own clock is asked to log a slot nobody logged this long after the slot (the task's own expected minutes, else this). */
export const LOG_ASK_DEFAULT_MIN = 30;
/** the doers that are asked: Muse wakes itself and used to leave a slot unlogged until the site wrote «فاتت» */
export const LOG_ASKED = ["muse"] as const;
export const asksForLog = (j: { assigneeKey?: string | null; wake: string }): boolean => j.wake === "self" && (LOG_ASKED as readonly string[]).includes(j.assigneeKey ?? "");
export const logAskAfterMin = (j: { expectedMin?: number | null }): number => (j.expectedMin && j.expectedMin > 0 ? j.expectedMin : LOG_ASK_DEFAULT_MIN);

export type WatchAction =
  | { type: "fire"; jobKey: string; slot: string }
  /** D216: the slot's time + the expected minutes passed and nothing was logged: a request to log it is opened for the doer, once per slot (its run is queued under the slot's ref) */
  | { type: "ask_log"; jobKey: string; slot: string }
  | { type: "miss"; jobKey: string; slot: string }
  | { type: "lose"; runId: string; /** a run from before the floor: closed with no notice (nothing is told about the past) and dated at its last word */ quiet?: true }
  | { type: "reopen_handoff"; id: string }
  | { type: "expire_handoff"; id: string }
  | { type: "close_handoff"; id: string }
  | { type: "finish_job"; jobKey: string }
  | { type: "expire_approval"; id: string }
  | { type: "stuck"; runId: string; minutes: number }
  /** T6 · D157: waiting more than 30 minutes on the OWNER (an approval step) — not «واقفة»: told once, inside the hourly digest */
  | { type: "owner_wait"; runId: string; minutes: number }
  | { type: "unlinked"; agentKey: string; jobs: number }
  | { type: "wait_slot"; jobKey: string; slot: string; why: WaitWhy }
  | { type: "skip_slot"; jobKey: string; slot: string; why: WaitWhy }
  | { type: "skip_waiting"; runId: string; why: WaitWhy; newer: string }
  /** `until` null: it waits for its doer (a one-off request has no next slot) */
  | { type: "hold_handoff"; id: string; why: WaitWhy; until: string | null }
  | { type: "release_hold"; runId: string }
  | { type: "agent_silent"; agentKey: string; jobs: number; since: string | null };

/** A waiting request about to run out is held this long before it would have (the watchdog passes every minute; a reader that ends requests must never get there first). */
export const HOLD_AHEAD_MIN = 5;
/** the most older waiting slots of one task set aside in one pass */
export const SKIP_PER_PASS = 20;

/** The key of the one notice about a silent agent: one per spell of silence (his last word is what tells one spell from the next). */
export const silentKey = (agentKey: string, lastSeenAt: Date | string | null): string => `agent.silent:${agentKey}:${lastSeenAt ? new Date(lastSeenAt).toISOString() : "never"}`;


export interface WatchJob extends SlotJob {
  key: string;
  enabled: boolean;
  archivedAt: Date | null;
  finishedAt: Date | null;
  mergedInto: string | null;
  /** green · yellow · red · black — a black job is forbidden to agents and to the site: nothing is expected of it */
  permission: string;
  wake: string;
  maxRunMin: number;
  createdAt: Date;
  scheduleChangedAt: Date | null;
  /** who carries it out (an Actor.key) — only read to say which agent is not connected */
  assigneeKey?: string | null;
  /** every step is «ناقص»: nobody has defined it yet, nothing is expected of it (src/core/alert-digest.ts) */
  draft?: boolean;
  /** false: its agent has no token or was never heard from — nothing is expected of its slots, and the agent is told about once */
  agentLinked?: boolean;
  /** the minutes the whole task is expected to take (the sheet's own): the doer is asked to log once the slot is this old */
  expectedMin?: number | null;
  /** v7 · 3-A: its doer is an agent the site hears from — when he last spoke, and the hours the owner marked as his sleep (none when he marked none) */
  agentWait?: { lastSeenAt: Date | null; hours: AsleepHours | null };
  /** v7 · step 4-A: it needs the laptop's browser and its own doer is not the laptop's — `agentWait` is the LAPTOP doer's (or none: nobody has it) and its slots wait «مستنية اللابتوب» */
  needsLaptop?: boolean;
  /** v7 · step 4-B: the task bends (it may wait for its doer the same day) and how many runs its doer can hold at once: a slot of a doer who is full waits «بالدور» */
  flexible?: boolean;
  doerConcurrency?: number;
  /** D130: a task that must start on time and names a fallback doer: its request goes to the fallback when it runs out, so it is never held */
  fallbackOnExpiry?: boolean;
  /** v7 · 3-A: the connection to the routine that wakes this task is refused (nothing is sent until the owner repairs it) */
  routineCut?: boolean;
}

export interface WatchRun {
  id: string;
  jobKey: string;
  ref: string;
  status: string;
  trigger: string;
  scheduledFor: Date | null;
  startedAt: Date;
  heartbeatAt: Date | null;
  updatedAt: Date;
  /** what it says (the line a waiting run keeps) */
  summary?: string | null;
  /** it is `waiting` and the step it waits on is the owner's approval (src/core/owner-wait.ts, told by the loader from the run's steps and the job's drawing) */
  waitsOnOwner?: boolean;
}

export interface WatchHandoff {
  id: string;
  workflowKey: string;
  runRef: string | null;
  status: string;
  expiresAt: Date | null;
  leaseUntil: Date | null;
  /** D216: a request for a proof outlives its run (it is closed when the proof arrives, not when the run ends) */
  kind?: string;
  /** v7 · step 4-B: who it was given to — a claimed whole run counts against that doer's room */
  assignee?: string | null;
}

export interface WatchApproval {
  id: string;
  status: string;
  expiresAt: Date | null;
  postponedUntil: Date | null;
}

export interface WatchSnapshot {
  jobs: WatchJob[];
  runs: WatchRun[];
  handoffs: WatchHandoff[];
  approvals: WatchApproval[];
  /** the first time the watchdog ever ran (Setting `watchdog.since`): nothing earlier is counted */
  since: Date;
  /** the agents already told about as «مش مربوط» (their notice exists): said once, never again */
  toldUnlinked?: readonly string[];
  /** the notices about a silent agent that already exist (their keys, `silentKey`): said once per spell of silence */
  toldSilent?: readonly string[];
}

const MIN = 60_000;
const ENDED = ["ok", "failed", "skipped", "missed", "lost"];
const isEnded = (status: string) => ENDED.includes(status);

/** Is anything expected of this job? On, not put away, not merged into another, not finished, not black. */
export const isWatched = (j: WatchJob): boolean => j.enabled && !j.archivedAt && !j.finishedAt && !j.mergedInto && j.permission !== "black";

/** The moment a run last gave a sign of life (the newest of its heartbeat, its writes and its start). */
export const lastActivity = (r: Pick<WatchRun, "startedAt" | "heartbeatAt" | "updatedAt">): number => Math.max(r.startedAt.getTime(), r.heartbeatAt?.getTime() ?? 0, r.updatedAt.getTime());

/** The oldest moment the watchdog still looks at: the first time it ever ran, and never more than the lookback — for slots and for runs alike. */
export const watchFloor = (since: Date, now: Date): number => Math.max(since.getTime(), now.getTime() - WATCH_LOOKBACK_H * 3_600_000);

/** Does this run answer this slot of the job? A manual run answers none; a run that carries its own `scheduledFor` answers the slot nearest to it (to the minute, not the millisecond). */
function answers(job: WatchJob, run: WatchRun, slot: Date): boolean {
  return slotOfRun(job, run)?.getTime() === slot.getTime();
}

export function watchPlan(s: WatchSnapshot, now: Date): WatchAction[] {
  const out: WatchAction[] = [];
  const t = now.getTime();
  const jobs = [...s.jobs].sort((a, b) => a.key.localeCompare(b.key));
  const byKey = new Map(jobs.map((j) => [j.key, j]));
  const runsOf = new Map<string, WatchRun[]>();
  for (const r of s.runs) runsOf.set(r.jobKey, [...(runsOf.get(r.jobKey) ?? []), r]);
  const runAt = new Map(s.runs.map((r) => [`${r.jobKey}\u0000${r.ref}`, r]));
  // v7 · 3-A: was this job's doer awake for this moment? `null` = he was (or the task has no doer to wait for): «فاتت» keeps its one meaning
  // v7 · 4-B: whole runs each doer holds now (from the requests already read: no query) — a task that bends and whose doer is FULL waits its turn («بالدور»)
  const holding = new Map<string, number>();
  // (a request whose run has ended, or whose lease has run out, is not held by anybody: this pass closes or reopens it)
  for (const h of s.handoffs) {
    if (h.status !== "claimed" || !h.assignee || !isRunKind(h.kind ?? "manual_run") || (h.leaseUntil && h.leaseUntil.getTime() <= t)) continue;
    const held = h.runRef ? runAt.get(`${h.workflowKey}\u0000${h.runRef}`) : undefined;
    if (held && isEnded(held.status)) continue;
    holding.set(h.assignee, (holding.get(h.assignee) ?? 0) + 1);
  }
  // the doer a request of this task goes to (the site's own tasks and tasks with no doer go to Claude's queue); a task the doer wakes himself needs no turn
  const busyOf = (job: WatchJob): boolean => job.flexible !== false && job.wake !== "self" && (holding.get(queueAssignee(job.assigneeKey)) ?? 0) >= Math.max(1, job.doerConcurrency ?? 1);
  // `scheduled` false: a request asked for by hand has no slot — it keeps D130 (waits for a busy doer until the end of its day), not this wait
  const whyOf = (job: WatchJob, slot: Date, scheduled = true): WaitWhy | null => waitWhy({ slot, now, agent: !!job.agentWait, lastSeenAt: job.agentWait?.lastSeenAt ?? null, hours: job.agentWait?.hours ?? null, cut: job.routineCut === true, laptop: job.needsLaptop === true, busy: scheduled && busyOf(job) });
  // the agents with something waiting for them while they are silent: ONE notice each, whatever the number of slots
  const silentJobs = new Map<string, Set<string>>();
  const sawSilent = (job: WatchJob, why: WaitWhy) => {
    if (why !== "agent" || !job.assigneeKey) return;
    // an agent who spoke a minute ago is awake: his slot waits, but nobody is told he is silent
    const seen = job.agentWait?.lastSeenAt;
    if (seen && now.getTime() - seen.getTime() <= AWAKE_WITHIN_MIN * 60_000) return;
    silentJobs.set(job.assigneeKey, (silentJobs.get(job.assigneeKey) ?? new Set()).add(job.key));
  };
  // the newest waiting slot of each job (this pass's, or an open request's): every older waiting one closes
  const newestWaiting = new Map<string, number>();

  // ── the slots ──
  const unlinked = new Map<string, number>();
  for (const job of jobs) {
    if (!isWatched(job)) continue;
    // a draft is not defined yet: nothing is expected of it, so nothing can be late
    if (job.draft) continue;
    // its agent is not connected: its slots are not «فاتت» one by one — the agent is told about once, below
    if (job.agentLinked === false && job.assigneeKey) {
      unlinked.set(job.assigneeKey, (unlinked.get(job.assigneeKey) ?? 0) + 1);
      continue;
    }
    const mine = runsOf.get(job.key) ?? [];
    const floor = Math.max(watchFloor(s.since, now), job.createdAt.getTime(), job.scheduleChangedAt?.getTime() ?? 0);
    const slots = jobSlots(job, new Date(floor), now);
    const grace = job.graceMin * MIN;
    // which slot each run answers, worked out once per run (not once per slot)
    const answered = new Set<number>();
    for (const r of mine) {
      const at = slotOfRun(job, r)?.getTime();
      if (at !== undefined) answered.add(at);
    }
    const asks = asksForLog(job);
    const askAfter = logAskAfterMin(job) * MIN;
    // v7 · 3-A: a slot whose doer was not awake for it WAITS: it is never «فاتت». Only the latest keeps a request; the older ones are «انتخطّت» with the reason
    const waiting: { slot: Date; why: WaitWhy; late: number }[] = [];
    for (const slot of slots) {
      if (answered.has(slot.getTime())) continue;
      const late = t - slot.getTime();
      const why = whyOf(job, slot);
      // D216: the doer is asked first (its request holds the slot with a queued run); the site writes «فاتت» only when nobody takes the request
      if (asks) {
        if (late <= askAfter) continue;
        if (why) waiting.push({ slot, why, late });
        else out.push({ type: "ask_log", jobKey: job.key, slot: slot.toISOString() });
        continue;
      }
      if (why && (job.wake !== "self" || late > grace)) waiting.push({ slot, why, late });
      else if (job.wake !== "self" && late <= grace) out.push({ type: "fire", jobKey: job.key, slot: slot.toISOString() });
      else if (late > grace) out.push({ type: "miss", jobKey: job.key, slot: slot.toISOString() });
    }
    waiting.sort((a, b) => a.slot.getTime() - b.slot.getTime());
    const latest = waiting[waiting.length - 1];
    let skipped = 0;
    for (const w of waiting) {
      // an idle agent the site wakes (the routine) has not spoken since his last run: that is not silence. Only a slot that is past its grace with nobody having answered counts as evidence
      if (w.late > grace) sawSilent(job, w.why);
      // a long silence of a task that runs every few minutes must not write hundreds of rows in one pass: the oldest few go now, the rest on the next passes (they are still unanswered slots)
      if (w !== latest) {
        if (skipped < SKIP_PER_PASS) out.push({ type: "skip_slot", jobKey: job.key, slot: w.slot.toISOString(), why: w.why });
        skipped++;
      }
      if (w !== latest) continue;
      // the latest, still inside its grace, is asked for the usual way (the site's own steps run, the routine is fired); only then does it wait
      else if (!asks && job.wake !== "self" && w.late <= grace) out.push({ type: "fire", jobKey: job.key, slot: w.slot.toISOString() });
      else out.push({ type: "wait_slot", jobKey: job.key, slot: w.slot.toISOString(), why: w.why });
    }
    if (latest) newestWaiting.set(job.key, latest.slot.getTime());
    // a one-off that ran is finished; a window past its end is finished
    if (job.kind === "once" && job.runsAt) {
      const at = new Date(job.runsAt);
      if (mine.some((r) => r.status === "ok" && answers(job, r, at))) out.push({ type: "finish_job", jobKey: job.key });
    } else if (job.kind === "window" && job.endsAt && new Date(job.endsAt).getTime() <= t) out.push({ type: "finish_job", jobKey: job.key });
  }

  const told = new Set(s.toldUnlinked ?? []);
  for (const [agentKey, n] of [...unlinked.entries()].filter(([k]) => !told.has(k)).sort((a, b) => a[0].localeCompare(b[0]))) out.push({ type: "unlinked", agentKey, jobs: n });

  // ── the runs ──
  const expiring = new Set(s.handoffs.filter((h) => h.status === "open" && h.expiresAt && h.expiresAt.getTime() <= t && h.runRef).map((h) => `${h.workflowKey}\u0000${h.runRef}`));
  const runFloor = watchFloor(s.since, now);
  for (const run of [...s.runs].sort((a, b) => a.id.localeCompare(b.id))) {
    const job = byKey.get(run.jobKey);
    if (!job) continue;
    // no storm out of the past: a run last heard from before the floor is not «lost» or «stuck» TODAY — nothing is told. But a run still marked `running` whose news stopped longer ago than its maxRunMin is not left «شغّالة» for ever
    // (a worker that was down for a day, a zombie from before the first pass): it is closed quietly, no notice, dated at its last word
    if (lastActivity(run) < runFloor) {
      if (run.status === "running" && t - (run.heartbeatAt ?? run.startedAt).getTime() > job.maxRunMin * MIN) out.push({ type: "lose", runId: run.id, quiet: true });
      continue;
    }
    if (run.status === "running") {
      const last = (run.heartbeatAt ?? run.startedAt).getTime();
      if (t - last > job.maxRunMin * MIN) out.push({ type: "lose", runId: run.id });
    } else if (run.status === "waiting") {
      const minutes = Math.floor((t - run.updatedAt.getTime()) / MIN);
      if (minutes > STUCK_WAITING_MIN) out.push({ type: run.waitsOnOwner ? "owner_wait" : "stuck", runId: run.id, minutes });
    } else if (run.status === "queued") {
      // D216: a request that asks the doer to log a slot already late is waited for from the moment it was asked, not from the slot
      const since = (asksForLog(job) ? run.startedAt : (run.scheduledFor ?? run.startedAt)).getTime();
      const minutes = Math.floor((t - since) / MIN);
      // a scheduled request that is about to end is «missed» in this very pass, not «stuck»; and a request for a doer who was not awake for it is not stuck: it waits, and the agent is told about once (below)
      if (t - since > job.graceMin * MIN && !expiring.has(`${run.jobKey}\u0000${run.ref}`) && !whyOf(job, run.scheduledFor ?? run.startedAt, !!run.scheduledFor)) out.push({ type: "stuck", runId: run.id, minutes });
    }
  }

  // ── the requests that wait (v7 · 3-A) ──
  // a scheduled request queued for a doer who was not awake for it keeps its place only while it is the latest of its task: a newer waiting slot closes it at once
  // (they go FIRST in the plan: opening the newer request sweeps the ones whose end has come, and the older one must be closed as «انتخطّت» before that)
  const closers: WatchAction[] = [];
  const queuedSlots = new Map<string, WatchRun[]>();
  for (const r of s.runs) if (r.status === "queued" && r.trigger === "schedule" && r.scheduledFor) queuedSlots.set(r.jobKey, [...(queuedSlots.get(r.jobKey) ?? []), r]);
  const closing = new Set<string>();
  for (const [key, list] of [...queuedSlots.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const job = byKey.get(key);
    if (!job) continue;
    const newest = Math.max(newestWaiting.get(key) ?? 0, ...list.map((r) => r.scheduledFor!.getTime()));
    for (const r of [...list].sort((a, b) => a.id.localeCompare(b.id))) {
      const why = whyOf(job, r.scheduledFor!);
      if (why && r.scheduledFor!.getTime() < newest) {
        closing.add(r.id);
        sawSilent(job, why);
        closers.push({ type: "skip_waiting", runId: r.id, why, newer: new Date(newest).toISOString() });
      }
    }
  }
  // the doer is back: a run that still says it waits for him stops saying so
  const releasing = new Set<string>();
  for (const r of s.runs.filter((x) => x.status === "queued" && waitingSummary(x.summary)).sort((a, b) => a.id.localeCompare(b.id))) {
    const job = byKey.get(r.jobKey);
    if (job && !whyOf(job, r.scheduledFor ?? r.startedAt, !!r.scheduledFor)) {
      releasing.add(r.id);
      out.push({ type: "release_hold", runId: r.id });
    }
  }

  // ── the requests ──
  const job0 = (h: WatchHandoff) => byKey.get(h.workflowKey);
  for (const h of [...s.handoffs].sort((a, b) => a.id.localeCompare(b.id))) {
    if (h.status !== "open" && h.status !== "claimed") continue;
    const run = h.runRef ? runAt.get(`${h.workflowKey}\u0000${h.runRef}`) : undefined;
    if (run && isEnded(run.status)) {
      if (h.kind !== "needs_proof") out.push({ type: "close_handoff", id: h.id });
      continue;
    }
    // v7 · 3-A: a run that waits on the owner's decision has two clocks, and both stop: its request neither runs out nor reopens (step 1-B ends it, the owner's answer or its own end)
    if (run?.waitsOnOwner) continue;
    // a held request with no end whose doer is back gets its usual end (whatever its run says now: the line may have been overwritten)
    if (h.status === "open" && !h.expiresAt && run && run.status === "queued" && job0(h) && !whyOf(job0(h)!, run.scheduledFor ?? run.startedAt, !!run.scheduledFor) && !releasing.has(run.id)) {
      releasing.add(run.id);
      out.push({ type: "release_hold", runId: run.id });
    }
    // a request for a doer who was not awake for it never «runs out» while it waits: about to, it is held — to the task's next slot, else until the doer is back
    const job = byKey.get(h.workflowKey);
    const why = job && run && run.status === "queued" && h.status === "open" && !closing.has(run.id) ? whyOf(job, run.scheduledFor ?? run.startedAt, !!run.scheduledFor) : null;
    if (job && why && h.expiresAt && !job.fallbackOnExpiry) {
      sawSilent(job, why);
      if (h.expiresAt.getTime() <= t + HOLD_AHEAD_MIN * MIN) {
        const next = run!.scheduledFor ? nextSlotAfter(job, run!.scheduledFor) : null;
        // its end is the next slot's own end (slot + grace): the newer request opens, and closes this one, before this one could run out
        const until = next ? new Date(next.getTime() + job.graceMin * MIN) : null;
        if (until === null || until.getTime() > h.expiresAt.getTime()) {
          out.push({ type: "hold_handoff", id: h.id, why, until: until ? until.toISOString() : null });
          continue;
        }
      }
    }
    if (h.status === "open" && h.expiresAt && h.expiresAt.getTime() <= t) out.push({ type: "expire_handoff", id: h.id });
    else if (h.status === "claimed" && h.leaseUntil && h.leaseUntil.getTime() <= t) out.push({ type: "reopen_handoff", id: h.id });
  }

  // ── ONE notice about a silent agent, whatever the number of slots that wait for him ──
  const toldSilent = new Set(s.toldSilent ?? []);
  for (const [agentKey, keys] of [...silentJobs.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const seen = jobs.find((j) => j.assigneeKey === agentKey && j.agentWait)?.agentWait?.lastSeenAt ?? null;
    if (!toldSilent.has(silentKey(agentKey, seen))) out.push({ type: "agent_silent", agentKey, jobs: keys.size, since: seen ? seen.toISOString() : null });
  }

  // ── the owner's decisions that ran out (a postponed one that is still asleep is not expired: it ends after it came back) ──
  for (const a of [...s.approvals].sort((x, y) => x.id.localeCompare(y.id))) {
    if (a.status === "pending" && a.expiresAt && a.expiresAt.getTime() <= t) out.push({ type: "expire_approval", id: a.id });
    else if (a.status === "postponed" && !a.postponedUntil && a.expiresAt && a.expiresAt.getTime() <= t) out.push({ type: "expire_approval", id: a.id });
  }
  return [...closers, ...out];
}

/** What the plan holds, counted by kind — for the heartbeat row and the log. */
export function countActions(actions: readonly WatchAction[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of actions) out[a.type] = (out[a.type] ?? 0) + 1;
  return out;
}
