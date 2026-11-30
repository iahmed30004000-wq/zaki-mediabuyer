/**
 * THE EXECUTORS (audit A16, D130) — pure. The site is the one clock, queue, rules and log; five executors carry work out. This says who they are, what each
 * reaches and how its work arrives, and what happens when a request's time runs out: wait its turn, go to the fallback, or be missed.
 */
import { keyMs, ammanKey } from "./dates";

export const EXECUTOR_KEYS = ["site", "claude", "muse", "hermes", "n8n"] as const;
export type ExecutorKey = (typeof EXECUTOR_KEYS)[number];

export interface ExecutorInfo {
  key: ExecutorKey;
  name: string;
  reach: string;
  receives: "internal" | "pull" | "push";
  how: string;
  concurrency: number;
}

export const EXECUTORS: readonly ExecutorInfo[] = [
  { key: "site", name: "الموقع", reach: "أدوات الموقع: الأرقام، المهام، الردود (قراءة)، وطلب موافقتك. النموذج: سيرفري (DeepSeek).", receives: "internal", how: "بياخد من دوره بالموقع", concurrency: 1 },
  { key: "claude", name: "Claude", reach: "القرارات والتحليل: باشتراكك (Claude Code الرسمي).", receives: "pull", how: "بيسحب شغله من موصّل الموقع، والموقع بيصحّي المنفّذ (routine)", concurrency: 1 },
  { key: "muse", name: "ميوز", reach: "المتصفح: واتساب، تيمو، صفحات فيسبوك، الـWorkspace.", receives: "pull", how: "بيسحب شغله من موصّل الموقع بتوكنه", concurrency: 1 },
  { key: "hermes", name: "هيرميز", reach: "سيرفرك: الشغل التقيل (تفريغ، سيناريوهات، صور، فيديو).", receives: "pull", how: "جدولته بتسأل موصّل الموقع بتوكنه", concurrency: 1 },
  { key: "n8n", name: "n8n", reach: "أتمتة ثابتة بلا تفكير: ويب هوك، مزامنة درايف، رفع، إشعارات.", receives: "push", how: "الموقع بيدفع الشغل على رابطه، وهو بيرد على عنوان التقرير", concurrency: 5 },
];

export const executorOf = (key: string): ExecutorInfo | undefined => EXECUTORS.find((e) => e.key === key);

export interface ExpiryFacts {
  /** how many it holds now */
  holding: number;
  concurrency: number;
  flexible: boolean;
  /** the moment the request was due */
  due: Date;
  now: Date;
  assignee: string;
  fallback: string | null;
}

export type Expiry =
  /** its executor is busy and the task bends: it stays in the queue, «بالدور» */
  | { do: "wait"; until: Date }
  /** the task must start on time: it goes to the fallback executor, once */
  | { do: "fallback"; to: string }
  | { do: "miss" };

/** How long a waiting request is given before it is looked at again. */
export const RECHECK_MIN = 5;

export function onExpiry(f: ExpiryFacts): Expiry {
  // a flexible task waits for a busy executor until the end of its own day
  if (f.flexible && f.holding >= Math.max(1, f.concurrency) && ammanKey(f.due) === ammanKey(f.now)) {
    const endOfDay = keyMs(ammanKey(f.due)) + 21 * 3_600_000;
    return { do: "wait", until: new Date(Math.min(f.now.getTime() + RECHECK_MIN * 60_000, endOfDay)) };
  }
  // the site's engine takes no requests from the queue, so it is never a fallback
  if (!f.flexible && f.fallback && f.fallback !== f.assignee && f.fallback !== "site") return { do: "fallback", to: f.fallback };
  return { do: "miss" };
}

export const PRIORITIES = ["high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

const rank = (p: string | null | undefined): number => (p === "high" ? 0 : p === "low" ? 2 : 1);

/** The queue's order: the more urgent first, then the one due earlier. */
export function queueOrder<T>(rows: readonly T[], of: (row: T) => { priority: string | null | undefined; due: Date | string }): T[] {
  const at = (d: Date | string) => (typeof d === "string" ? Date.parse(d) : d.getTime());
  return [...rows].sort((a, b) => rank(of(a).priority) - rank(of(b).priority) || at(of(a).due) - at(of(b).due));
}

/** The requests that count against an executor's concurrency: whole runs. A stuck step it unblocks on the way does not. */
export const RUN_KINDS = ["manual_run", "resume"] as const;
export const isRunKind = (kind: string): boolean => (RUN_KINDS as readonly string[]).includes(kind);

/** May this executor take one more? */
export const hasRoom = (holding: number, concurrency: number): boolean => holding < Math.max(1, concurrency);
