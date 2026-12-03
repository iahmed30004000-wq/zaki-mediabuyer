/**
 * WHAT THE SITE READS FROM ITSELF (T8 · D166) — for the jobs that report on the day. Three views, each a handful of lines of counts and words: the day's run table (how many tasks finished, broke, were missed, and which of them
 * broke and why), the day's numbers (spend · orders · confirmed · delivered, by the site's own code, «—» when a number is not known), and the replies system's last reading (how many wait and how long a first answer takes).
 * Nothing is read from outside here and nothing is written; no name, phone or address of a customer exists in any of it.
 */
import { ammanKey } from "@/core/dates";
import { PROBLEMS, TABLE_WORD, type TableState } from "@/core/run-table";
import { loadRunTable } from "@/lib/run-table";
import { db } from "./db";

export interface RunTableToday {
  counts: Partial<Record<TableState, number>>;
  /** the tasks that broke, were missed or wait for the owner: «#12 name» · the state · one line of why */
  problems: { task: string; state: string; why: string }[];
}

/** Today's (or yesterday's) run table, as the dashboard shows it; null when the site has no runs to show (a demo site). */
export async function readRunTableToday(now: Date, range: "today" | "yesterday" = "today"): Promise<RunTableToday | null> {
  const v = await loadRunTable({ tr: range }, null, now);
  if (v.demo) return null;
  const counts: Partial<Record<TableState, number>> = {};
  for (const [k, n] of Object.entries(v.counts)) if (n > 0 && k !== "off") counts[k as TableState] = n;
  const problems = v.rows
    .filter((r) => PROBLEMS.has(r.state))
    .slice(0, 20)
    .map((r) => ({ task: `${r.number === null ? "" : `#${r.number} `}${r.name}`.slice(0, 80), state: TABLE_WORD[r.state], why: (r.broke ?? "").slice(0, 120) }));
  return { counts, problems };
}

/** The numbers of the day the report holds; each is the site's own number or null. */
export const DAY_NUMBERS = [
  ["spend", "الصرف"],
  ["ordersIn", "الطلبات"],
  ["confirmed", "المؤكد"],
  ["delivered", "المُسلَّم"],
] as const;

export interface RepliesLast {
  unanswered: number | null;
  firstResponseMin: number | null;
  measuredAt: string | null;
}

/** The replies system's last good reading, from the sync that already runs every quarter of an hour; null when it has never read. */
export async function readRepliesLast(): Promise<RepliesLast | null> {
  const run = await db.jobRun.findFirst({ where: { job: "replies.sync", status: "ok" }, orderBy: { startedAt: "desc" } });
  const s = run?.stats as Record<string, unknown> | null | undefined;
  if (!s || typeof s !== "object") return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return { unanswered: num(s.unanswered), firstResponseMin: num(s.firstResponseMin), measuredAt: typeof s.measuredAt === "string" ? s.measuredAt : null };
}

export const todayKey = (now: Date): string => ammanKey(now);
