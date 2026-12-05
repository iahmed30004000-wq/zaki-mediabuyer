/**
 * S4 — the plain half of the workflow model (the words, the statuses, the order of the steps and the state of a run), apart from the schemas (`zod`): a screen that only reads a run takes this file and does not carry the
 * validation library. `workflow.ts` says everything here again, so every other file keeps asking it. Only TYPES come from there.
 */
import type { WfGraph, WfNode } from "./workflow";

export const NODE_TYPES = ["trigger", "step", "condition", "approval", "wait", "notify"] as const;
// `agent` (LEGO · L0): any agent of the directory carries the step out, and WHO is the node's `assignee` (an Actor key) — a new agent needs no code and no new executor.
export const EXECUTORS = ["claude_task", "claude_mcp", "claude_desktop", "claude_api", "hermes", "muse", "n8n", "telegram", "http", "person", "system", "agent"] as const;
/** The doers the site itself may run (D35): n8n, an HTTP address, Telegram. Lives here, with the other executors, so a screen can ask without loading node:crypto. */
export const SITE_EXECUTORS = ["n8n", "http", "telegram"] as const;
export type SiteExecutor = (typeof SITE_EXECUTORS)[number];
export const isSiteExecutor = (x: string | undefined): x is SiteExecutor => !!x && (SITE_EXECUTORS as readonly string[]).includes(x);

export { assigneeOfExecutor } from "./assignee";

/** What the rule of the executor `agent` needs to know about an actor of the directory. */
export interface DoerActor {
  key: string;
  kind: string;
  active: boolean;
}

/**
 * The executor `agent` means «the agent named as the assignee does it» (LEGO · L0), so the name must be real: an actor of the directory, of kind agent, switched on.
 * Checks the workflow's own executor (with its `assigneeKey`) and every node whose executor is `agent` (with its `assignee`). Returns the refusal in Arabic, or null.
 * Anything else is not touched: the old executors need no assignee.
 */
export function agentDoerRefusal(input: { executor?: string | null; assigneeKey?: string | null; graph?: WfGraph | null }, actors: readonly DoerActor[]): string | null {
  const check = (key: string | null | undefined, where: string): string | null => {
    if (!key) return `${where}اختار الوكيل اللي بينفّذها من الفريق`;
    const a = actors.find((x) => x.key === key);
    if (!a) return `${where}الوكيل «${key}» مش موجود بالفريق`;
    if (a.kind !== "agent") return `${where}«${key}» مش وكيل — هاد شخص`;
    if (!a.active) return `${where}الوكيل «${key}» مطفي`;
    return null;
  };
  if (input.executor === "agent") {
    const bad = check(input.assigneeKey, "");
    if (bad) return bad;
  }
  for (const n of input.graph?.nodes ?? []) {
    if (n.executor !== "agent") continue;
    const bad = check(n.assignee, `الخطوة «${n.label.slice(0, 40)}»: `);
    if (bad) return bad;
  }
  return null;
}

export const PERMISSIONS = ["green", "yellow", "red", "black"] as const;
export const DATA_SOURCES = ["api", "mcp", "manual"] as const;
export const NODE_STATUSES = ["waiting", "running", "done", "failed", "handoff", "approval", "skipped"] as const;
/**
 * Every status a run can have (docs/rebuild-v6/01-model.md §4). `queued`, `missed` and `lost` are written by the site only: an agent that
 * sends one of them is refused (the tool's schema lists AGENT_RUN_STATUSES).
 */
export const RUN_STATUSES = ["queued", "running", "waiting", "ok", "failed", "skipped", "missed", "lost"] as const;
/** What an agent may say about its own run. */
export const AGENT_RUN_STATUSES = ["running", "ok", "failed", "waiting", "skipped"] as const;
/** A run in one of these has ended: only the site's own buttons (retry) reopen it. */
export const TERMINAL_RUN_STATUSES = ["ok", "failed", "skipped", "missed", "lost"] as const;

export type NodeType = (typeof NODE_TYPES)[number];
export type Executor = (typeof EXECUTORS)[number];
export type Permission = (typeof PERMISSIONS)[number];
export type DataSource = (typeof DATA_SOURCES)[number];
export type NodeStatus = (typeof NODE_STATUSES)[number];
export type RunStatus = (typeof RUN_STATUSES)[number];

export const EXECUTOR_AR: Record<Executor, string> = {
  claude_task: "Claude (مهمة مجدولة)",
  claude_mcp: "Claude (MCP)",
  claude_desktop: "Claude Desktop",
  claude_api: "Claude API",
  hermes: "هيرمز",
  muse: "ميوز",
  n8n: "n8n",
  telegram: "بوت تيليجرام",
  http: "HTTP API",
  person: "شخص",
  system: "النظام",
  agent: "وكيل",
};

export const PERMISSION_AR: Record<Permission, string> = { green: "أخضر — بلا موافقة", yellow: "أصفر — بقاعدة وسقف", red: "أحمر — بموافقتك أول", black: "أسود — ممنوع على الوكلاء" };

export interface NodeState {
  status: NodeStatus;
  at: string;
  note?: string;
  /** v6: when the step started / ended (the first «running» writes startedAt; done · failed · skipped write endedAt and keep startedAt) */
  startedAt?: string;
  endedAt?: string;
  /** v6: why it failed (≤ 300 characters; the server passes it through the customer-data filter) */
  error?: string;
  /** D209 · ج: the proof the agent gives that the step really happened — a link, a number or a short sentence (≤ 300; through the customer-data filter). A step is green only with a proof or a note */
  proof?: string;
  /** v6: which try this is (a retry from the owner's button, or the agent running the step again, makes it 2, 3…) */
  attempt?: number;
  /** v6: the site guessed this from the status of the run — the agent did not send it */
  inferred?: true;
}
export type NodeStates = Record<string, NodeState>;

/** The nodes in the order they run (a topological order that keeps the drawn order for ties); a loop's rest is appended. */
export function stepOrder(g: WfGraph): WfNode[] {
  const indeg = new Map(g.nodes.map((n) => [n.id, 0]));
  for (const e of g.edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const out: WfNode[] = [];
  const left = [...g.nodes];
  while (left.length) {
    const i = left.findIndex((n) => (indeg.get(n.id) ?? 0) === 0);
    const n = i === -1 ? left[0]! : left[i]!;
    left.splice(i === -1 ? 0 : i, 1);
    out.push(n);
    for (const e of g.edges) if (e.from === n.id) indeg.set(e.to, (indeg.get(e.to) ?? 1) - 1);
  }
  return out;
}

const ENDED: readonly NodeStatus[] = ["done", "failed", "skipped"];

/**
 * New states with `updates` applied on top (a state that was not mentioned stays). The times are the site's: the first «running» writes
 * `startedAt` (a step that goes on, or waits and goes on, keeps it); done · failed · skipped write `endedAt` and keep `startedAt`; running a
 * step that had ended is a new try (`attempt` + 1, the old end and error are gone).
 */
export function mergeNodeStates(prev: NodeStates, updates: { id: string; status: NodeStatus; note?: string; error?: string; proof?: string }[], at: string, known?: Set<string>): NodeStates {
  const next: NodeStates = { ...prev };
  for (const u of updates) {
    if (known && !known.has(u.id)) continue;
    const was = prev[u.id];
    const retry = u.status === "running" && !!was && ENDED.includes(was.status);
    const startedAt = u.status === "running" ? (retry || !was?.startedAt ? at : was.startedAt) : was?.startedAt;
    const attempt = retry ? (was.attempt ?? 1) + 1 : was?.attempt;
    next[u.id] = {
      status: u.status,
      at,
      ...(u.note ? { note: u.note.slice(0, 200) } : {}),
      ...(startedAt ? { startedAt } : {}),
      ...(ENDED.includes(u.status) ? { endedAt: at } : {}),
      ...(u.error ? { error: u.error.slice(0, 300) } : {}),
      // the proof stays when the step is reported again without one (a later «done» line does not wipe it)
      ...((u.proof ?? (u.status === "done" ? was?.proof : undefined)) ? { proof: (u.proof ?? was!.proof!).slice(0, 300) } : {}),
      ...(attempt ? { attempt } : {}),
    };
  }
  return next;
}

/**
 * What the canvas shows when a run reports only its status: a finished run ends with every node done; a failed one
 * turns the running node red; a run that waits turns its running node into the gate it is stuck at; a run that just
 * started has its trigger done and the next node running — so a caller that only says «started» still makes it move.
 */
export function settleStates(g: WfGraph, states: NodeStates, status: RunStatus, at: string): NodeStates {
  const order = stepOrder(g).filter((n) => !n.disabled);
  const next: NodeStates = { ...states };
  const terminal = (s?: NodeState) => s?.status === "done" || s?.status === "failed" || s?.status === "skipped";
  // everything written here is the site's guess from the status of the run, not the agent's word: it says so (`inferred`)
  if (status === "ok") {
    for (const n of order) if (!terminal(next[n.id])) next[n.id] = { status: "done", at, endedAt: at, ...(next[n.id]?.startedAt ? { startedAt: next[n.id]!.startedAt } : {}), inferred: true };
  } else if (status === "failed" || status === "lost") {
    const running = order.filter((n) => next[n.id]?.status === "running");
    if (running.length) for (const n of running) next[n.id] = { ...next[n.id]!, status: "failed", at, endedAt: at, inferred: true };
    else if (status === "failed") {
      const first = order.find((n) => !terminal(next[n.id]));
      if (first) next[first.id] = { status: "failed", at, endedAt: at, inferred: true };
    }
  } else if (status === "waiting") {
    for (const n of order) if (next[n.id]?.status === "running") next[n.id] = { ...next[n.id]!, status: n.type === "approval" ? "approval" : "handoff", at, inferred: true };
  } else if (status === "skipped") {
    for (const n of order) if (["running", "handoff", "approval"].includes(next[n.id]?.status ?? "")) next[n.id] = { ...next[n.id]!, status: "skipped", at, endedAt: at, inferred: true };
  } else if (status === "running" && !Object.keys(next).length) {
    const [first, second] = order;
    if (first) next[first.id] = { status: "done", at, endedAt: at, inferred: true };
    if (second) next[second.id] = { status: "running", at, startedAt: at, inferred: true };
  }
  return next;
}
