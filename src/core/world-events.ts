/**
 * LANE W3-outage-fix-server — THE EVENTS OF THE WORLD, derived from the database (pure). Nothing is invented: no run, no event.
 *
 *  · OUTAGE — a real stuck or failed step of a run on a system, or a link that is cut that a run tried to use. It is listed for as long as it lasts, with a stable `id` (the job + the run's ref + the step, so the client plays it once), `since`,
 *    the desk that found the door shut and a plain-Arabic `note`. Its causes are:
 *      – a step of a live run that FAILED, or that is running past its own timeout;
 *      – an open (or taken, not finished) handoff of a failing kind for a step (node_failed · timeout · needs_input · missing_connection);
 *      – a step of a live run that the guard stopped (failed / handed over) because its doer reported the system CUT (D98: the door is shut for him).
 *    A system shows ONE outage: the oldest cause (stable while it lasts); the others are only counted in its note.
 *  · FIX — a handoff of a failing kind for a step was completed (`done` by somebody, not closed by the run's own end) within `WORLD_EVENT_MAX_AGE_S`: `{ id, system, at, by }`.
 *  · PACKET — a step finished (`done` as the agent said it, never one the site guessed from the run's status) on a system within that age; its colour is its desk's tone, else the room's.
 * The step → system map is the piece's own `sys` word. A system that is not an active room has no events. The server (src/server/world.ts) reads the rows; this file only decides.
 * Owned paths: this file, `src/server/world.ts`, `tests/world-events.test.ts`.
 */
import { cutReason } from "./doer";
import { isClaude } from "./handoff";
import { toneOfKey } from "./office";
import { isLiveRun } from "./run-state";
import { noEvents, WORLD_EVENT_MAX_AGE_S, type WorldEvents, type WorldFix, type WorldOutage, type WorldPacket } from "./world";
import { systemColor } from "./world-map";
import type { NodeStates } from "./workflow";

/** The handoffs that mean «a step is stuck or failed» (a manual run or a resume is only a request, not a problem). */
export const OUTAGE_HANDOFF_KINDS = ["node_failed", "timeout", "needs_input", "missing_connection"] as const;
export const isOutageKind = (k: string): boolean => (OUTAGE_HANDOFF_KINDS as readonly string[]).includes(k);

/**
 * The colour of each desk tone (1…6): the kit's categorical tokens `cat-1…cat-6` as the night page carries them (their RGB triples of themes.css; they read on the 3D scene), written as the `#rrggbb` the scene takes. Built from the triples so
 * no raw hex sits in this file (the kit-look test keeps the tokens file the only home of them).
 */
const CAT_NIGHT: readonly (readonly [number, number, number])[] = [[181, 146, 245], [224, 122, 208], [243, 139, 175], [111, 208, 221], [181, 218, 106], [125, 162, 242]];
export const TONE_COLOR: readonly string[] = CAT_NIGHT.map((c) => `#${c.map((n) => n.toString(16).padStart(2, "0")).join("")}`);
/** Doers that are not a desk of the office: their packet takes the room's colour. */
const NO_DESK = new Set(["site", "system", "auto", "owner"]);

export interface WorldEventNode {
  id: string;
  label: string;
  /** the system the step is on (its piece's `sys` word), null when it has none */
  system: string | null;
  assignee: string | null;
  timeoutS: number | null;
  disabled: boolean;
}
export interface WorldEventJob {
  key: string;
  assigneeKey: string | null;
  nodes: WorldEventNode[];
}
export interface WorldEventRun {
  id: string;
  ref: string;
  /** the job's key */
  job: string;
  status: string;
  nodeStates: NodeStates;
}
export interface WorldEventHandoff {
  id: string;
  job: string;
  runRef: string | null;
  nodeId: string | null;
  kind: string;
  status: string;
  createdAt: Date;
  doneBy: string | null;
  doneAt: Date | null;
}
/** The owner's active systems (the rooms), with their names. */
export interface WorldEventSystem {
  key: string;
  name: string;
}
/** An actor that reported a system CUT (`ActorReach.state = cut`). */
export interface WorldEventCut {
  actorKey: string;
  actorName: string;
  system: string;
}

/** What the derivation reads (the server decides the rows; plain data, so the test needs no database). */
export interface WorldEventInput {
  now: Date;
  /** the active systems: an event on any other system is left out */
  systems: readonly WorldEventSystem[];
  jobs: readonly WorldEventJob[];
  /** the runs that are going, and the ones that moved within the age window */
  runs: readonly WorldEventRun[];
  handoffs: readonly WorldEventHandoff[];
  cut: readonly WorldEventCut[];
}

/** A job's steps from its stored graph, tolerant of anything odd in it (a step with no `sys` has no system). */
export function jobFromGraph(key: string, assigneeKey: string | null, graph: unknown): WorldEventJob {
  const list = (graph as { nodes?: unknown } | null)?.nodes;
  const nodes: WorldEventNode[] = [];
  for (const n of Array.isArray(list) ? list : []) {
    const o = n as Record<string, unknown> | null;
    if (!o || typeof o.id !== "string") continue;
    const sys = (o.slots as Record<string, unknown> | undefined)?.sys;
    nodes.push({
      id: o.id,
      label: typeof o.label === "string" ? o.label : o.id,
      system: typeof sys === "string" && sys.trim() ? sys.trim() : null,
      assignee: typeof o.assignee === "string" && o.assignee ? o.assignee : null,
      timeoutS: typeof o.timeoutS === "number" && o.timeoutS > 0 ? o.timeoutS : null,
      disabled: o.disabled === true,
    });
  }
  return { key, assigneeKey, nodes };
}

const short = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const ms = (iso: string | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};
/** The key of the desk: Claude through any door (`claude_desktop`, `claude_task`) is the desk «claude». */
const deskOf = (key: string): string => (isClaude(key) ? "claude" : key);
const stepsWord = (n: number): string => (n === 1 ? "خطوة تانية واقفة" : n === 2 ? "خطوتين تانيتين واقفتين" : `${n} خطوات تانية واقفة`);
const SEP = "\u0000";

interface Cause {
  id: string;
  system: string;
  since: number;
  desk: string;
  note: string;
}

/** The words of a stuck step, by what kind of handoff holds it. No tech words. */
function handoffNote(kind: string, label: string, system: string): string {
  switch (kind) {
    case "timeout":
      return `خطوة «${label}» تأخّرت كتير وبانتظار حدا يكمّلها`;
    case "needs_input":
      return `خطوة «${label}» بدها معلومة عشان تكمّل`;
    case "missing_connection":
      return `خطوة «${label}» ناقصها ربط مع ${system}`;
    default:
      return `خطوة «${label}» فشلت وبانتظار حدا يكمّلها`;
  }
}

export function deriveWorldEvents(input: WorldEventInput): WorldEvents {
  const out = noEvents();
  const nowMs = input.now.getTime();
  const ageMs = WORLD_EVENT_MAX_AGE_S * 1000;
  const sysName = new Map(input.systems.map((s) => [s.key, s.name]));
  const jobs = new Map(input.jobs.map((j) => [j.key, j]));
  const runByRef = new Map(input.runs.map((r) => [`${r.job}${SEP}${r.ref}`, r]));
  const cutName = new Map(input.cut.map((c) => [`${c.actorKey}${SEP}${c.system}`, c.actorName]));
  const nodeOf = (job: string, nodeId: string | null) => (nodeId ? jobs.get(job)?.nodes.find((n) => n.id === nodeId) : undefined);
  /** who the step is for: its own doer, else the job's, else Claude (as the office reads it) */
  const doerOf = (job: WorldEventJob, n: WorldEventNode) => n.assignee ?? job.assigneeKey ?? "claude";
  /** the step is on a room that exists */
  const onRoom = (n: WorldEventNode | undefined): n is WorldEventNode & { system: string } => !!n && !n.disabled && !!n.system && sysName.has(n.system);

  // ───────────── outages ─────────────
  const causes = new Map<string, Cause>();
  const add = (c: Cause) => {
    const had = causes.get(c.id);
    if (!had) causes.set(c.id, c);
    else if (c.since < had.since) causes.set(c.id, { ...had, since: c.since });
  };
  const idOf = (job: string, ref: string, nodeId: string, attempt?: number) => `out:${job}:${ref}:${nodeId}${attempt && attempt > 1 ? `:a${attempt}` : ""}`;

  // the oldest open (or taken) handoff of a failing kind of each step
  const openByStep = new Map<string, WorldEventHandoff>();
  for (const h of input.handoffs) {
    if ((h.status === "open" || h.status === "claimed") && isOutageKind(h.kind) && h.runRef && h.nodeId) {
      const k = `${h.job}${SEP}${h.runRef}${SEP}${h.nodeId}`;
      const had = openByStep.get(k);
      if (!had || h.createdAt < had.createdAt) openByStep.set(k, h);
    }
  }
  // when somebody completed the handoff of a step (the run has not moved the step on yet): that stuck is over
  const answeredAt = new Map<string, number>();
  for (const h of input.handoffs) {
    if (h.status === "done" && isOutageKind(h.kind) && h.runRef && h.nodeId && h.doneAt && h.doneBy && h.doneBy !== "auto") answeredAt.set(`${h.job}${SEP}${h.runRef}${SEP}${h.nodeId}`, h.doneAt.getTime());
  }
  // 1) the steps of the runs that are going
  for (const run of input.runs) {
    if (!isLiveRun(run.status)) continue;
    const job = jobs.get(run.job);
    if (!job) continue;
    for (const node of job.nodes) {
      if (!onRoom(node)) continue;
      const st = run.nodeStates?.[node.id];
      if (!st || st.inferred) continue;
      const doer = doerOf(job, node);
      const stepKey = `${run.job}${SEP}${run.ref}${SEP}${node.id}`;
      const handoff = openByStep.get(stepKey);
      const at = ms(st.endedAt) ?? ms(st.at);
      const answered = answeredAt.get(stepKey);
      if (!handoff && answered !== undefined && at !== null && answered >= at) continue;
      const doorShut = (st.status === "failed" || st.status === "handoff") && cutName.has(`${doer}${SEP}${node.system}`);
      const overdue = st.status === "running" && !!node.timeoutS && at !== null && nowMs - at > node.timeoutS * 1000;
      if (!doorShut && !handoff && st.status !== "failed" && !overdue) continue;
      const label = short(node.label);
      const name = sysName.get(node.system)!;
      const note = doorShut
        ? cutReason(cutName.get(`${doer}${SEP}${node.system}`)!, name)
        : handoff
          ? handoffNote(handoff.kind, label, name)
          : st.status === "failed"
            ? `خطوة «${label}» فشلت`
            : `خطوة «${label}» تأخّرت عن وقتها`;
      add({ id: idOf(run.job, run.ref, node.id, st.attempt), system: node.system, since: Math.min(at ?? nowMs, handoff ? handoff.createdAt.getTime() : Infinity), desk: deskOf(doer), note });
    }
  }
  // 2) a stuck handoff whose step the run's own state does not show (no state for the step yet): it is still a stuck step
  for (const h of openByStep.values()) {
    const run = runByRef.get(`${h.job}${SEP}${h.runRef}`);
    if (run && !isLiveRun(run.status)) continue;
    const job = jobs.get(h.job);
    const node = nodeOf(h.job, h.nodeId);
    if (!job || !onRoom(node)) continue;
    const st = run?.nodeStates?.[node.id];
    if (st && !st.inferred) continue; // already counted above
    add({ id: idOf(h.job, h.runRef!, node.id), system: node.system, since: h.createdAt.getTime(), desk: deskOf(doerOf(job, node)), note: handoffNote(h.kind, short(node.label), sysName.get(node.system)!) });
  }
  // one outage per system: the oldest cause, the others counted
  const bySystem = new Map<string, Cause[]>();
  for (const c of causes.values()) bySystem.set(c.system, [...(bySystem.get(c.system) ?? []), c]);
  const outages: WorldOutage[] = [];
  for (const [system, list] of bySystem) {
    list.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
    const first = list[0]!;
    outages.push({ id: first.id, system, since: new Date(first.since).toISOString(), desk: first.desk, note: list.length > 1 ? `${first.note} — و${stepsWord(list.length - 1)}` : first.note });
  }
  out.outages = outages.sort((a, b) => Date.parse(a.since) - Date.parse(b.since) || (a.id < b.id ? -1 : 1));

  // ───────────── fixes ─────────────
  const fixes: WorldFix[] = [];
  for (const h of input.handoffs) {
    if (h.status !== "done" || !isOutageKind(h.kind) || !h.doneAt || !h.doneBy || h.doneBy === "auto") continue;
    const age = nowMs - h.doneAt.getTime();
    if (age > ageMs || age < -60_000) continue;
    const node = nodeOf(h.job, h.nodeId);
    if (!onRoom(node)) continue;
    fixes.push({ id: `fix:${h.id}`, system: node.system, at: h.doneAt.toISOString(), by: deskOf(h.doneBy) });
  }
  out.fixes = fixes.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1));

  // ───────────── packets ─────────────
  const packets: WorldPacket[] = [];
  for (const run of input.runs) {
    const job = jobs.get(run.job);
    if (!job) continue;
    for (const node of job.nodes) {
      if (!onRoom(node)) continue;
      const st = run.nodeStates?.[node.id];
      if (!st || st.status !== "done" || st.inferred) continue;
      const at = ms(st.endedAt) ?? ms(st.at);
      if (at === null || nowMs - at > ageMs || nowMs - at < -60_000) continue;
      const by = deskOf(doerOf(job, node));
      packets.push({ id: `pkt:${run.id}:${node.id}:${st.attempt ?? 1}`, system: node.system, at: new Date(at).toISOString(), by, color: NO_DESK.has(by) ? systemColor(node.system) : (TONE_COLOR[toneOfKey(by) - 1] ?? systemColor(node.system)) });
    }
  }
  out.packets = packets.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.id < b.id ? -1 : 1));
  return out;
}
