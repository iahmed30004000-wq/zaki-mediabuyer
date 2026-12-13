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
 *
 * A DRAFT (every step «ناقص») is not watched at all, and neither are the slots of a job whose agent is not connected (T4 · D137, src/core/alert-digest.ts).
 *
 * No storm out of the past: the slots counted for a job start at the newest of «the first time the watchdog ever ran» (`since`), the day the job
 * was made, the day its schedule last changed — and never more than the last 6 hours. The same goes for the runs: a run whose last word is older than
 * that (a zombie from before the watchdog, or from a long outage) is not «lost» or «stuck» now — nothing is told about the past.
 */
import { jobSlots, slotOfRun, type SlotJob } from "./slot-for";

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
  | { type: "unlinked"; agentKey: string; jobs: number };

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
    for (const slot of slots) {
      if (answered.has(slot.getTime())) continue;
      const late = t - slot.getTime();
      // D216: the doer is asked first (its request holds the slot with a queued run); the site writes «فاتت» only when nobody takes the request
      if (asks) {
        if (late > askAfter) out.push({ type: "ask_log", jobKey: job.key, slot: slot.toISOString() });
        continue;
      }
      if (job.wake !== "self" && late <= grace) out.push({ type: "fire", jobKey: job.key, slot: slot.toISOString() });
      else if (late > grace) out.push({ type: "miss", jobKey: job.key, slot: slot.toISOString() });
    }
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
      // a scheduled request that is about to end is «missed» in this very pass, not «stuck»
      if (t - since > job.graceMin * MIN && !expiring.has(`${run.jobKey}\u0000${run.ref}`)) out.push({ type: "stuck", runId: run.id, minutes });
    }
  }

  // ── the requests ──
  for (const h of [...s.handoffs].sort((a, b) => a.id.localeCompare(b.id))) {
    if (h.status !== "open" && h.status !== "claimed") continue;
    const run = h.runRef ? runAt.get(`${h.workflowKey}\u0000${h.runRef}`) : undefined;
    if (run && isEnded(run.status)) {
      if (h.kind !== "needs_proof") out.push({ type: "close_handoff", id: h.id });
    }
    else if (h.status === "open" && h.expiresAt && h.expiresAt.getTime() <= t) out.push({ type: "expire_handoff", id: h.id });
    else if (h.status === "claimed" && h.leaseUntil && h.leaseUntil.getTime() <= t) out.push({ type: "reopen_handoff", id: h.id });
  }

  // ── the owner's decisions that ran out (a postponed one that is still asleep is not expired: it ends after it came back) ──
  for (const a of [...s.approvals].sort((x, y) => x.id.localeCompare(y.id))) {
    if (a.status === "pending" && a.expiresAt && a.expiresAt.getTime() <= t) out.push({ type: "expire_approval", id: a.id });
    else if (a.status === "postponed" && !a.postponedUntil && a.expiresAt && a.expiresAt.getTime() <= t) out.push({ type: "expire_approval", id: a.id });
  }
  return out;
}

/** What the plan holds, counted by kind — for the heartbeat row and the log. */
export function countActions(actions: readonly WatchAction[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of actions) out[a.type] = (out[a.type] ?? 0) + 1;
  return out;
}
