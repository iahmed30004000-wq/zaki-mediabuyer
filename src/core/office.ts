/**
 * THE OFFICE (docs/lego/SPEC.md · L5): who is working now, drawn as desks. Pure — the server hands over the rows it read (actors, who reaches what, the runs that are going, the approvals that wait, the requests
 * nobody finished, the team's tasks) and this puts them together. A desk says ONLY what the site saw: a run's node state, an approval, a request somebody took, a call at the door (`lastSeenAt`), a reach an agent
 * reported — never a guess, never an example. A person's «جاهز» is not claimed: the site does not see a person's presence, so it says what he has on his board.
 */
import { actorOwnsAssignee } from "./handoff";
import { AWAKE_WITHIN_MIN } from "./jobs-live";
import { isPieceKey, pieceDef } from "./pieces";
import { TEAMS, teamLabel } from "./directory";
import type { NodeStates, WfGraph, WfNode } from "./workflow";
import { agoWords } from "./bell";

export const DESK_STATES = ["working", "waiting", "cut", "ready", "off"] as const;
export type DeskState = (typeof DESK_STATES)[number];

/** More desks than this and the rooms fold, the silent ones go to the end, and a search appears. */
export const BIG_OFFICE = 12;

export interface OfficeActor {
  key: string;
  name: string;
  kind: "agent" | "person";
  team: string | null;
  active: boolean;
  thinks: boolean;
  preset: string | null;
  lastSeenAt: Date | null;
  /** the owner's order of desks (L6); null = by name */
  deskOrder: number | null;
}
export interface OfficeReach {
  actorKey: string;
  system: string;
  state: string;
  note: string | null;
  checkedAt: Date | null;
}
export interface OfficeJob {
  id: string;
  key: string;
  name: string;
  assigneeKey: string | null;
  graph: WfGraph;
}
export interface OfficeRun {
  id: string;
  workflowId: string;
  status: string;
  startedAt: Date;
  nodeStates: NodeStates;
  /** the Actor.key that logged it (the one who is doing the run): when he is a desk of the office, the run is HIS, whoever the job is assigned to */
  doneBy?: string | null;
}
export interface OfficeApproval {
  id: string;
  title: string;
  workflowKey: string | null;
}
/** A job that is switched on, with who carries it out (for «his tasks» on a desk's sheet). */
export interface OfficeCarried {
  key: string;
  name: string;
  assigneeKey: string | null;
}
export interface OfficeRequest {
  assignee: string;
  status: string;
  claimedBy: string | null;
  workflowKey: string;
  title: string;
}

export interface OfficeInput {
  now: Date;
  actors: readonly OfficeActor[];
  /** system key → its name (what the owner calls it) */
  systems: Readonly<Record<string, string>>;
  reach: readonly OfficeReach[];
  /** the runs that are going: queued · running · waiting */
  runs: readonly OfficeRun[];
  jobs: readonly OfficeJob[];
  approvals: readonly OfficeApproval[];
  requests: readonly OfficeRequest[];
  /** the team's tasks that are not done: the assignee key of each */
  taskAssignees: readonly (string | null)[];
  /** the jobs that are on (not archived, not switched off): whose they are */
  carried?: readonly OfficeCarried[];
}

/** What a desk is doing right now: the piece, its sentence, the task it belongs to. */
export interface DeskWork {
  jobKey: string;
  jobName: string;
  nodeId: string | null;
  sentence: string;
  /** the name of the piece's icon (the screen maps it), null for an old step */
  icon: string | null;
  /** the system the piece is on (its `sys` word), null when it has none */
  system: string | null;
  /** L6: that system is one the doer reported CUT — the piece he is on cannot reach it (the desk and the piece say so) */
  blocked: DeskCut | null;
}
export interface DeskCut {
  system: string;
  name: string;
  /** what the agent said about it («التوكن انتهى»): what fixes it, in his own words */
  note: string | null;
  checkedAt: string | null;
}
/** A system as one actor reaches it (everything an agent reported, not only what is cut). */
export interface DeskReach {
  system: string;
  name: string;
  state: "ok" | "limited" | "cut";
  note: string | null;
  checkedAt: string | null;
}
export interface DeskView {
  key: string;
  name: string;
  kind: "agent" | "person" | "owner";
  team: string | null;
  /** 1…6 */
  tone: number;
  state: DeskState;
  /** one line in plain words */
  line: string;
  work: DeskWork | null;
  /** a decision of his that waits for the owner: a badge on the desk — it never covers the work he is on (state stays «working») */
  pending: DeskWork | null;
  /** he cannot reach at least one system (the red plug) */
  cut: boolean;
  cutFrom: DeskCut[];
  /** everything he reported about the systems (ok · limited · cut) */
  reach: DeskReach[];
  /** the jobs that are on and are his (up to 12) */
  carries: { key: string; name: string }[];
  /** requests waiting for him */
  queued: number;
  tasks: number;
  inactive: boolean;
  /** an agent that has not spoken within AWAKE_WITHIN_MIN (or never) */
  silent: boolean;
  lastSeenAt: string | null;
  deskOrder: number | null;
  /** a colour for his character (`#RRGGBB`) when the source knows one; the site's own desks leave it out and take the colour of their tone (only the parity harness sets it, src/lego/fixtures) */
  color?: string;
}
export interface Room {
  key: string;
  name: string;
  kind: "agents" | "team";
  /** two desks to a row for agents, three for people */
  columns: 2 | 3;
  desks: DeskView[];
}
export interface OfficeView {
  at: string;
  rooms: Room[];
  counters: { working: number; waiting: number; cut: number };
  /** approvals that wait for the owner */
  deciding: number;
  total: number;
  /** a big office: rooms fold, the silent go last, a search appears */
  big: boolean;
}

// ───────────────────────────── the words ─────────────────────────────

/** The imperative that starts a sentence of the catalog, as «what he is doing now». */
const PRESENT: Record<string, string> = {
  اقرا: "عم يقرا",
  "دوّر": "عم يدوّر",
  راقب: "عم يراقب",
  شيل: "عم يشيل",
  "خلّي": "عم يخلّي",
  اختار: "عم يختار",
  احسب: "عم يحسب",
  قارن: "عم يقارن",
  "عدّ": "عم يعدّ",
  طابق: "عم يطابق",
  "وزّع": "عم يوزّع",
  "سمّي": "عم يسمّي",
  "لخّص": "عم يلخّص",
  "صنّف": "عم يصنّف",
  "قيّم": "عم يقيّم",
  اكتب: "عم يكتب",
  "طلّع": "عم يطلّع",
  شوف: "عم يشوف",
  ابحث: "عم يبحث",
  اعمل: "عم يعمل",
  "استنّى": "عم يستنّى",
  "سلّم": "عم يسلّم",
  اطلب: "عم يطلب",
  "ذكّر": "عم يذكّر",
  "جهّز": "عم يجهّز",
  "شيّك": "عم يشيّك",
  ابعت: "عم يبعت",
  انشر: "عم ينشر",
  "سجّل": "عم يسجّل",
  احفظ: "عم يحفظ",
  ارفع: "عم يرفع",
  "حدّث": "عم يحدّث",
  "نفّذ": "عم ينفّذ",
  "كمّل": "عم يتأكد",
  "نبّهني": "عم ينبّهك",
  إذا: "عم يتأكد",
};

const LEGACY_VERB = /^(اقرا|قارن|قرّر|نفّذ|استنى موافقتي|بلّغ|اطلب من حدا):\s*/;

const cut = (s: string, n = 64) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** «اقرا الطلبات من نظام الطلبات» → «عم يقرا الطلبات من نظام الطلبات». An old step («اقرا: …») keeps its words; anything else is «عم ينفّذ: …». */
export function presentLine(label: string): string {
  const first = label.trim().split(/\s+/)[0] ?? "";
  const legacy = LEGACY_VERB.exec(label);
  if (legacy) return cut(`عم ينفّذ: ${label.slice(legacy[0].length)}`);
  const verb = PRESENT[first];
  if (verb) return cut(`${verb}${label.trim().slice(first.length)}`);
  return cut(`عم ينفّذ: ${label.trim()}`);
}

/** A colour (1…6) for a person or an agent, from his key: the same key is always the same colour. */
export const toneOfKey = (key: string): number => ([...key].reduce((n, c) => n + c.charCodeAt(0), 0) % 6) + 1;

// ───────────────────────────── who does a step ─────────────────────────────

/** The key of the one a node is for: the node's own `assignee`, else the job's, else Claude (what the queue always took). */
const actorOfNode = (n: WfNode, job: OfficeJob): string => n.assignee ?? job.assigneeKey ?? "claude";

/** The icon of a node's piece, or null for an old step. */
const iconOf = (n: WfNode): string | null => (n.piece && isPieceKey(n.piece) ? (pieceDef(n.piece)?.icon ?? null) : null);

const workOf = (job: OfficeJob, n: WfNode | null): DeskWork => ({ jobKey: job.key, jobName: job.name, nodeId: n?.id ?? null, sentence: n?.label ?? job.name, icon: n ? iconOf(n) : null, system: n?.slots?.sys ?? null, blocked: null });

// ───────────────────────────── the office ─────────────────────────────

export function buildOffice(input: OfficeInput): OfficeView {
  const now = input.now.getTime();
  const jobById = new Map(input.jobs.map((j) => [j.id, j]));
  const jobByKey = new Map(input.jobs.map((j) => [j.key, j]));

  // what each actor is doing, from the runs that are going (the first one found is the one shown, the others only count)
  const working = new Map<string, DeskWork>();
  const waiting = new Map<string, DeskWork>();
  const actorKeys = new Set(input.actors.map((a) => a.key));
  for (const run of input.runs) {
    const job = jobById.get(run.workflowId);
    if (!job) continue;
    const byId = new Map(job.graph.nodes.map((n) => [n.id, n]));
    // the run is the doer's own (`doneBy`, when he is a desk here); a step that names someone else stays that someone's, else the job's carrier
    const doer = run.doneBy && actorKeys.has(run.doneBy) ? run.doneBy : null;
    const whoOf = (n: WfNode | null): string => n?.assignee ?? doer ?? job.assigneeKey ?? "claude";
    let marked = false;
    for (const [id, st] of Object.entries(run.nodeStates ?? {})) {
      const n = byId.get(id);
      if (!n) continue;
      if (st.status === "approval" || (st.status === "running" && n.type === "approval")) {
        const who = whoOf(n);
        if (!waiting.has(who)) waiting.set(who, workOf(job, n));
      } else if (st.status === "running") {
        const who = whoOf(n);
        if (!working.has(who)) working.set(who, workOf(job, n));
        marked = true;
      }
    }
    // a run that is going with no step marked is its doer at work (the site saw the run, not which step) — also when a decision of his waits: the work is still going
    if (!marked && run.status === "running") {
      const who = whoOf(null);
      if (!working.has(who)) working.set(who, workOf(job, null));
    }
  }
  // a request an actor took is work he is on; a request nobody took waits in his queue
  const queued = new Map<string, number>();
  for (const r of input.requests) {
    if (r.status === "claimed" && r.claimedBy) {
      if (!working.has(r.claimedBy)) {
        const job = jobByKey.get(r.workflowKey);
        working.set(r.claimedBy, { jobKey: r.workflowKey, jobName: job?.name ?? r.workflowKey, nodeId: null, sentence: r.title, icon: null, system: null, blocked: null });
      }
    } else if (r.status === "open") {
      for (const a of input.actors) if (actorOwnsAssignee(a.key, r.assignee)) queued.set(a.key, (queued.get(a.key) ?? 0) + 1);
    }
  }
  // an approval that waits belongs to the one who carries the job out
  for (const ap of input.approvals) {
    const job = ap.workflowKey ? jobByKey.get(ap.workflowKey) : undefined;
    if (!job) continue;
    const who = job.assigneeKey ?? "claude";
    if (!waiting.has(who)) waiting.set(who, { jobKey: job.key, jobName: job.name, nodeId: null, sentence: ap.title, icon: "ShieldCheck", system: null, blocked: null });
  }

  const tasksOf = (key: string) => input.taskAssignees.filter((a) => a === key).length;
  const reachOf = (key: string): DeskCut[] =>
    input.reach
      .filter((r) => r.actorKey === key && r.state === "cut")
      .map((r) => ({ system: r.system, name: input.systems[r.system] ?? r.system, note: r.note, checkedAt: r.checkedAt ? r.checkedAt.toISOString() : null }));

  const desks: DeskView[] = input.actors.map((a) => {
    const cutFrom = reachOf(a.key);
    const reach: DeskReach[] = input.reach
      .filter((r) => r.actorKey === a.key && (r.state === "ok" || r.state === "limited" || r.state === "cut"))
      .map((r) => ({ system: r.system, name: input.systems[r.system] ?? r.system, state: r.state as DeskReach["state"], note: r.note, checkedAt: r.checkedAt ? r.checkedAt.toISOString() : null }));
    const carries = (input.carried ?? []).filter((j) => actorOwnsAssignee(a.key, j.assigneeKey ?? "claude")).slice(0, 12).map((j) => ({ key: j.key, name: j.name }));
    const base = { key: a.key, name: a.name, team: a.team, tone: toneOfKey(a.key), cut: cutFrom.length > 0, cutFrom, reach, carries, queued: queued.get(a.key) ?? 0, tasks: tasksOf(a.key), lastSeenAt: a.lastSeenAt ? a.lastSeenAt.toISOString() : null, deskOrder: a.deskOrder };
    const kind: DeskView["kind"] = a.key === "owner" ? "owner" : a.kind;
    const seenMin = a.lastSeenAt ? (now - a.lastSeenAt.getTime()) / 60_000 : null;
    const awake = a.kind === "agent" && seenMin !== null && seenMin <= AWAKE_WITHIN_MIN;
    const silent = a.kind === "agent" && !awake;
    const queueNote = base.queued > 0 ? ` — عنده ${base.queued} بالانتظار` : "";
    if (!a.active) return { ...base, kind, state: "off", line: "موقوف", work: null, pending: null, inactive: true, silent: false };
    // the piece he is on is on a system he reported cut: it cannot reach it
    const mark = (w: DeskWork | undefined): DeskWork | undefined => (w && w.system ? { ...w, blocked: cutFrom.find((c) => c.system === w.system) ?? null } : w);
    const wait = mark(waiting.get(a.key)) ?? null;
    // the work he is on comes first: a decision that waits for the owner is a badge over it (`pending`), never a cover
    const work = mark(working.get(a.key));
    if (work) return { ...base, kind, state: "working", line: presentLine(work.sentence), work, pending: wait, inactive: false, silent: false };
    if (wait) return { ...base, kind, state: "waiting", line: "ناطر موافقتك", work: wait, pending: wait, inactive: false, silent };
    if (cutFrom.length) return { ...base, kind, state: "cut", line: `مقطوع عن ${cutFrom.map((c) => c.name).join(" و")}`, work: null, pending: null, inactive: false, silent };
    if (a.kind === "person") return { ...base, kind, state: "ready", line: base.tasks > 0 ? `عنده ${base.tasks === 1 ? "مهمة وحدة" : `${base.tasks} مهام`}${queueNote}` : `ما عنده شي هلق${queueNote}`, work: null, pending: null, inactive: false, silent: false };
    if (awake) return { ...base, kind, state: "ready", line: `جاهز${queueNote}`, work: null, pending: null, inactive: false, silent: false };
    const since = seenMin === null ? null : agoWords(seenMin).replace(/^قبل\s*/, "");
    return { ...base, kind, state: "ready", line: since ? `ساكت من ${since}${queueNote}` : `ما ظهر لسا${queueNote}`, work: null, pending: null, inactive: false, silent: true };
  });

  const big = desks.length > BIG_OFFICE;
  const rank = (d: DeskView) => (d.inactive ? 2 : big && d.silent && d.state === "ready" ? 1 : 0);
  const order = (a: DeskView, b: DeskView) => rank(a) - rank(b) || (a.deskOrder ?? 9999) - (b.deskOrder ?? 9999) || a.name.localeCompare(b.name, "ar");

  const rooms: Room[] = [];
  const agents = desks.filter((d) => d.kind === "agent").sort(order);
  if (agents.length) rooms.push({ key: "agents", name: "الوكلاء", kind: "agents", columns: 2, desks: agents });
  const people = desks.filter((d) => d.kind !== "agent");
  const teamKeys = [...TEAMS.map((t) => t.key as string), ...[...new Set(people.map((d) => d.team).filter((t): t is string => !!t && !TEAMS.some((x) => x.key === t)))]];
  for (const t of teamKeys) {
    const here = people.filter((d) => d.team === t).sort(order);
    if (here.length) rooms.push({ key: `team:${t}`, name: teamLabel(t), kind: "team", columns: 3, desks: here });
  }
  const loose = people.filter((d) => !d.team).sort(order);
  if (loose.length) rooms.push({ key: "team:none", name: "الفريق", kind: "team", columns: 3, desks: loose });

  return {
    at: input.now.toISOString(),
    rooms,
    counters: { working: desks.filter((d) => d.state === "working").length, waiting: desks.filter((d) => d.pending !== null).length, cut: desks.filter((d) => d.cut).length },
    deciding: input.approvals.length,
    total: desks.length,
    big,
  };
}

/** The desks that match what was typed in the search box (a name, or a word of what he is doing). */
export function searchDesks(view: OfficeView, q: string): DeskView[] {
  const needle = q.trim().toLowerCase();
  const all = view.rooms.flatMap((r) => r.desks);
  if (!needle) return all;
  return all.filter((d) => d.name.toLowerCase().includes(needle) || d.line.toLowerCase().includes(needle) || (d.work?.jobName ?? "").toLowerCase().includes(needle));
}

// ───────────────────────────── the order of desks (L6) ─────────────────────────────

/** The same list with one key moved up (−1) or down (+1); at the edge, or for a key that is not there, the list as it was. */
export function moveKey(keys: readonly string[], key: string, by: -1 | 1): string[] {
  const at = keys.indexOf(key);
  const to = at + by;
  if (at < 0 || to < 0 || to >= keys.length) return [...keys];
  const out = [...keys];
  [out[at], out[to]] = [out[to]!, out[at]!];
  return out;
}

/** The order to save: each room's desks in the order the owner left them, one list after the other (the order inside a room is all that matters, a desk never changes room). */
export const orderOfRooms = (rooms: readonly Pick<Room, "desks">[]): string[] => rooms.flatMap((r) => r.desks.map((d) => d.key));
