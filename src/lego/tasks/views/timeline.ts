/**
 * THE DAY ON A TIME AXIS («خط زمني»): every moment of today (the working day 06:00 → 06:00, Amman) of every enabled task is a node — finished, running, waiting, stopped, missed or still to come. The moments are the ones the old «جدول اليوم»
 * knew (`TasksMapped.day`, from `buildDayBoard`): slots of the schedule matched with the runs that answered them. A task that runs every few hours has several nodes. The axis goes from the first moment to the last, hour by hour, and the «هلق» marker
 * stands where the clock is. Pure.
 */
import type { WordState } from "@/core/state-word";
import { CLAUDE_TOOK } from "../pill";
import type { TasksMapped } from "../types";
import { matches, momentWord, msOf } from "./model";

export type NodeKind = "done" | "run" | "wait" | "zap" | "missed" | "next" | "skipped";

/** The look of each state of a moment: the mockup's piece looks — a finished one `done`, the going one `cur`, the stopped one `zap` — and the calm ones. */
export const KIND_OF: Record<WordState, NodeKind> = {
  done: "done",
  run: "run",
  approval: "wait",
  stuck: "wait",
  queued: "wait",
  wait_agent: "wait",
  wait_link: "wait",
  wait_laptop: "wait",
  wait_queue: "wait",
  fail: "zap",
  lost: "zap",
  missed: "missed",
  next: "next",
  skipped: "skipped",
  unjudged: "skipped",
  laptop: "skipped",
  job_on: "next",
  job_off: "skipped",
};

export interface TlNode {
  id: string;
  at: string;
  ms: number;
  time: string;
  taskId: string;
  name: string;
  ic: string;
  kind: NodeKind;
  /** the pill: its words, and the mockup's pill class */
  word: string;
  pill: string;
  /** a request for Claude is really open for the run of this moment (the lightning sparks and «انقطعت · Claude استلم» is said) */
  claude: boolean;
  line: string | null;
  href: string;
}

export interface TlHour {
  /** the hour as a whole number of hours since the epoch (the key of the block) */
  key: number;
  /** «08:00» */
  label: string;
  nodes: TlNode[];
}

export interface Timeline {
  hours: TlHour[];
  total: number;
  /** how many moments in each look (the line under the title) */
  counts: Partial<Record<NodeKind, number>>;
}

const HOUR = 3_600_000;
const pad = (n: number) => String(n).padStart(2, "0");
/** The hour on the Amman clock (UTC+3 all year: the country stays on summer time). */
const ammanHour = (ms: number): number => new Date(ms + 3 * HOUR).getUTCHours();

const PILL: Record<NodeKind, string> = { done: "pill s-ok", run: "pill s-work", wait: "pill s-wait", zap: "pill s-bad", missed: "pill", next: "pill", skipped: "pill" };

export function buildTimeline(data: Pick<TasksMapped, "tasks" | "extra" | "day">, q = ""): Timeline {
  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  const nodes: TlNode[] = [];
  for (const m of data.day ?? []) {
    const t = byId.get(m.jobKey);
    const x = data.extra[m.jobKey];
    if (!t || !x || !matches(t.n, q)) continue;
    const kind = KIND_OF[m.state];
    const claude = kind === "zap" && m.runId !== null && x.runId === m.runId && x.claudeHandoff && x.zap != null;
    nodes.push({ id: m.id, at: m.at, ms: msOf(m), time: m.time, taskId: t.id, name: t.n, ic: t.ic, kind, word: claude ? CLAUDE_TOOK : momentWord(m.state), pill: PILL[claude ? "zap" : kind], claude, line: m.line, href: x.href });
  }
  nodes.sort((a, b) => a.ms - b.ms || a.name.localeCompare(b.name, "ar"));
  const hours: TlHour[] = [];
  const counts: Timeline["counts"] = {};
  for (const n of nodes) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
  if (nodes.length) {
    const first = Math.floor(nodes[0]!.ms / HOUR);
    const last = Math.floor(nodes[nodes.length - 1]!.ms / HOUR);
    for (let k = first; k <= last; k++) hours.push({ key: k, label: `${pad(ammanHour(k * HOUR))}:00`, nodes: [] });
    for (const n of nodes) hours[Math.floor(n.ms / HOUR) - first]!.nodes.push(n);
  }
  return { hours, total: nodes.length, counts };
}

export interface NowPlace {
  /** the marker stands above the first hour, below the last one, or inside the hour `hour` (an index of `hours`) after its first `after` nodes */
  edge: "before" | "after" | "inside";
  hour: number;
  after: number;
}

/** Where the «هلق» marker goes on the axis for the clock `nowMs`: nodes whose moment has come stand above it, the ones still ahead below. */
export function nowPlace(tl: Pick<Timeline, "hours">, nowMs: number): NowPlace | null {
  const hs = tl.hours;
  if (!hs.length) return null;
  const first = hs[0]!.key;
  const k = Math.floor(nowMs / HOUR);
  if (k < first) return { edge: "before", hour: 0, after: 0 };
  if (k > hs[hs.length - 1]!.key) return { edge: "after", hour: hs.length - 1, after: hs[hs.length - 1]!.nodes.length };
  const h = k - first;
  return { edge: "inside", hour: h, after: hs[h]!.nodes.filter((n) => n.ms <= nowMs).length };
}

/** «13:20» on the Amman clock. */
export const clockWords = (ms: number): string => `${pad(ammanHour(ms))}:${pad(new Date(ms + 3 * HOUR).getUTCMinutes())}`;
