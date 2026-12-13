/**
 * THE LIVE ANSWER (docs/rebuild-v6/01-model.md §13), put together from plain rows — pure. The server asks four or five tables once each and hands the
 * rows here; the same function answers for one run or for fifty. The rope's lamps and the sentence under it come from `run-state.ts`, so «شغّالة» means one
 * thing everywhere.
 */
import { actorOwnsAssignee } from "./handoff";
import { AWAKE_WITHIN_MIN, presenceOf, waitingSummary, type AsleepSetting, type Presence } from "./presence";
import { runLamp, runSentence, runSteps, stepLamp, isUnconfirmed, isNoProof, type Lamp } from "./run-state";
import type { NodeStates, WfGraph } from "./workflow";

export { AWAKE_WITHIN_MIN };

export interface LiveActor {
  key: string;
  name: string;
  kind: string;
  active: boolean;
  lastSeenAt: Date | null;
}
export interface LiveJob {
  id: string;
  key: string;
  name: string;
  number: number | null;
  assigneeKey: string | null;
  version: number;
  graph: WfGraph;
}
export interface LiveRun {
  id: string;
  workflowId: string;
  ref: string;
  status: string;
  scheduledFor: Date | null;
  startedAt: Date;
  heartbeatAt: Date | null;
  finishedAt: Date | null;
  endReason: string | null;
  summary: string | null;
  doneBy: string | null;
  graphVersion: number | null;
  nodeStates: NodeStates;
}
export interface LiveRequest {
  id: string;
  workflowKey: string;
  assignee: string;
  kind: string;
  createdAt: Date;
}

export interface LiveStep {
  id: string;
  /** the step's place among the run's steps, from 1 */
  n: number;
  /** «3.2»: job number . place (null when the job has no number) */
  no: string | null;
  label: string;
  lamp: Lamp;
  note: string | null;
  startedAt: string | null;
  endedAt: string | null;
  error: string | null;
  inferred: boolean;
  /** D209 · ج: done with nothing to show for it (or only guessed): grey, «ما وصل تأكيد» */
  unconfirmed?: boolean;
  noProof?: boolean;
}
export interface LiveRunOut {
  id: string;
  jobKey: string;
  jobNumber: number | null;
  jobName: string;
  status: string;
  lamp: Lamp;
  scheduledFor: string | null;
  startedAt: string;
  heartbeatAt: string | null;
  sentence: string;
  /** v7 · 3-A: a request that only waits for a doer who cannot answer («مستنية الوكيل» / «مستنية الاتصال»): nothing is moving, so it does not keep the screens on the fast pace */
  holding: boolean;
  steps: LiveStep[];
}
export interface LiveAgent {
  key: string;
  name: string;
  state: Presence;
  lastSeenAt: string | null;
  queued: number;
  /** «07:00»: when his marked hours end, said only while he is «نايم» */
  asleepUntil: string | null;
}
export interface LiveOut {
  at: string;
  agents: LiveAgent[];
  runs: LiveRunOut[];
  queue: { id: string; jobKey: string; assignee: string; since: string; kind: string }[];
}

/** The graph a run is read against: the version it began with when the site kept it, else the job's current one. */
export function graphOfRun(run: Pick<LiveRun, "graphVersion">, job: Pick<LiveJob, "version" | "graph">, versions: ReadonlyMap<string, WfGraph>, jobId: string): WfGraph {
  if (run.graphVersion == null || run.graphVersion === job.version) return job.graph;
  return versions.get(`${jobId}:${run.graphVersion}`) ?? job.graph;
}

export function buildLive(input: { actors: LiveActor[]; jobs: LiveJob[]; runs: LiveRun[]; versions: ReadonlyMap<string, WfGraph>; requests: LiveRequest[]; now: Date; /** the hours the owner marked as an agent's sleep (empty: nobody is «نايم») */ asleep?: AsleepSetting }): LiveOut {
  const { now } = input;
  const nameOf = new Map(input.actors.map((a) => [a.key, a.name]));
  const jobById = new Map(input.jobs.map((j) => [j.id, j]));

  const runs: LiveRunOut[] = [];
  for (const r of input.runs) {
    const job = jobById.get(r.workflowId);
    if (!job) continue;
    const graph = graphOfRun(r, job, input.versions, job.id);
    const states = r.nodeStates ?? {};
    const sentence = runSentence(
      { graph, assigneeName: nameOf.get(job.assigneeKey ?? "claude") ?? null },
      { status: r.status, startedAt: r.startedAt.toISOString(), scheduledFor: r.scheduledFor?.toISOString() ?? null, heartbeatAt: r.heartbeatAt?.toISOString() ?? null, finishedAt: r.finishedAt?.toISOString() ?? null, summary: r.summary, endReason: r.endReason, nodeStates: states },
      now,
    );
    runs.push({
      id: r.id,
      jobKey: job.key,
      jobNumber: job.number,
      jobName: job.name,
      status: r.status,
      lamp: runLamp(r),
      scheduledFor: r.scheduledFor?.toISOString() ?? null,
      startedAt: r.startedAt.toISOString(),
      heartbeatAt: r.heartbeatAt?.toISOString() ?? null,
      sentence,
      holding: r.status === "queued" && waitingSummary(r.summary) !== null,
      steps: runSteps(graph).map((n, i) => {
        const s = states[n.id];
        return { id: n.id, n: i + 1, no: job.number === null ? null : `${job.number}.${i + 1}`, label: n.label, lamp: stepLamp(s), note: s?.note ?? null, startedAt: s?.startedAt ?? null, endedAt: s?.endedAt ?? null, error: s?.error ?? null, inferred: s?.inferred === true, unconfirmed: isUnconfirmed(s), noProof: isNoProof(s) };
      }),
    });
  }

  const queue = input.requests.map((q) => ({ id: q.id, jobKey: q.workflowKey, assignee: q.assignee, since: q.createdAt.toISOString(), kind: q.kind }));
  const agents: LiveAgent[] = input.actors
    .filter((a) => a.kind === "agent" && a.active)
    .map((a) => {
      const going = input.runs.some((r) => {
        if (r.status !== "running") return false;
        const owner = r.doneBy ?? jobById.get(r.workflowId)?.assigneeKey ?? "claude";
        return actorOwnsAssignee(a.key, owner) && actorOwnsAssignee(owner, a.key);
      });
      const hours = input.asleep?.[a.key] ?? null;
      const state = presenceOf({ going, lastSeenAt: a.lastSeenAt, hours, now });
      return { key: a.key, name: a.name, state, lastSeenAt: a.lastSeenAt?.toISOString() ?? null, queued: input.requests.filter((q) => actorOwnsAssignee(a.key, q.assignee) && actorOwnsAssignee(q.assignee, a.key)).length, asleepUntil: state === "asleep" ? (hours?.to ?? null) : null };
    })
    .sort((x, y) => x.key.localeCompare(y.key));
  return { at: now.toISOString(), agents, runs, queue };
}

/** How often a screen asks for the live answer: every 5 seconds while a run is going (queued · running · waiting), every 30 otherwise (the query also pauses when the tab is hidden). A request that only waits for its doer (hours, maybe) is not «going»: v7 · 3-A. */
export const LIVE_POLL_MS = { busy: 5_000, idle: 30_000 } as const;
export const livePollMs = (out: Pick<LiveOut, "runs"> | undefined): number => (out && out.runs.some((r) => !r.holding) ? LIVE_POLL_MS.busy : LIVE_POLL_MS.idle);

/**
 * A short text that changes exactly when something a screen draws has changed (a run began, moved to another status or step, spoke, or went away; a request was taken). A screen that
 * was drawn on the server asks for the live answer, compares the signature with the last one, and reads itself again only when it differs — so it follows a run without a reload and
 * without redrawing for nothing. `jobKey` / `runId` narrow it to what the screen shows; no filter = everything live.
 */
export function liveSignature(out: LiveOut | undefined, filter: { jobKey?: string; runId?: string } = {}): string | null {
  if (!out) return null;
  const runs = out.runs.filter((r) => (!filter.jobKey || r.jobKey === filter.jobKey) && (!filter.runId || r.id === filter.runId));
  const queue = out.queue.filter((q) => !filter.jobKey || q.jobKey === filter.jobKey);
  return [...runs.map((r) => `${r.id}:${r.status}:${r.heartbeatAt ?? ""}:${r.steps.map((s) => s.lamp[0]).join("")}`).sort(), ...queue.map((q) => `q:${q.id}`).sort()].join("|");
}

/** D197: a screen is redrawn from the server at most once in this long — a busy run changes its signature every few seconds, and every redraw is a whole page of reads. */
export const REFRESH_GAP_MS = 30_000;

export interface RefreshInput {
  /** the signature the screen on show was drawn for (null before the first answer) */
  seen: string | null;
  /** the signature of the latest live answer */
  sig: string | null;
  /** when the screen was last redrawn (ms; 0 = never) */
  lastAt: number;
  now: number;
  /** the tab is hidden: nobody is looking, so nothing is redrawn until it shows again */
  hidden: boolean;
}
export interface RefreshStep {
  act: "none" | "refresh" | "later";
  /** the signature to remember afterwards */
  seen: string | null;
  /** with `later`: how long until a redraw is allowed */
  waitMs?: number;
}

/** What `LiveRefresh` does with a new live answer. Pure: the first answer is only remembered, a hidden tab waits, a redraw too soon after the last one waits for the gap to pass. */
export function refreshStep(i: RefreshInput): RefreshStep {
  if (i.sig === null) return { act: "none", seen: i.seen };
  if (i.seen === null) return { act: "none", seen: i.sig };
  if (i.seen === i.sig) return { act: "none", seen: i.seen };
  if (i.hidden) return { act: "none", seen: i.seen };
  const wait = REFRESH_GAP_MS - (i.now - i.lastAt);
  if (wait > 0) return { act: "later", seen: i.seen, waitMs: wait };
  return { act: "refresh", seen: i.sig };
}
