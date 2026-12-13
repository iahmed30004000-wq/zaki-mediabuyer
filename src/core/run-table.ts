/**
 * «جدول المهام» (audit A15, D126) — pure. One row per scheduled run of the window (a task that runs five times a day is five rows), plus the runs nobody
 * scheduled. The slots and which run answers which are the day line's (src/core/timeline.ts), over the same rows: nothing is stored for this table.
 *
 * Rules: a task that is switched off is ONE quiet row, with no runs and never «فاتت». A slot from before the task existed (or before its time was last
 * changed) that nothing answered is not a row. «شو تعطّل» is one line in Arabic: a step's own name and the reason the run gave — never a key, never English.
 */
import { ammanKey, addDays, isKey } from "./dates";
import { dayLine, workdayBounds, workdayOf, type LineJob, type LineRun } from "./timeline";
import type { RoleKey } from "./roles";
import { stateOfRun, whoIs, resultLinkFor, type Names, type ViewJob, type ViewRun } from "./tasks-view";
import { wordOf } from "./state-word";
import { jobStanding } from "./alert-digest";
import { OWNER_WAIT_WORD } from "./owner-wait";
import { LAPTOP_WORD, failedForLaptop } from "./laptop-marker";
import { LATE_WORD, isLateRun } from "./slot-repair";

export const TABLE_STATES = ["done", "broke", "missed", "run", "decision", "wait", "next", "skipped", "unjudged", "laptop", "off"] as const;
export type TableState = (typeof TABLE_STATES)[number];

export const TABLE_WORD: Record<TableState, string> = { done: "تمت", broke: "تعطّلت", missed: "فاتت", run: "شغّالة", decision: OWNER_WAIT_WORD, wait: "واقفة — بدها حدا", next: "جايّة", skipped: "انتخطت", unjudged: "بلا حكم", laptop: LAPTOP_WORD, off: "مطفية" };
export const TABLE_TONE: Record<TableState, "ok" | "danger" | "warn" | "info" | "neutral"> = { done: "ok", broke: "danger", missed: "warn", run: "info", decision: "warn", wait: "warn", next: "neutral", skipped: "neutral", unjudged: "neutral", laptop: "neutral", off: "neutral" };
/** what «بس المتعطّل» keeps */
export const PROBLEMS: ReadonlySet<TableState> = new Set<TableState>(["broke", "missed", "decision", "wait"]);

export interface TableRow {
  id: string;
  jobKey: string;
  /** the task's own number, as every screen shows it */
  number: number | null;
  name: string;
  who: string;
  whoKey: string | null;
  enabled: boolean;
  state: TableState;
  word: string;
  /** one line when it broke, stopped or never came */
  broke: string | null;
  /** the moment it was due (ISO) — null for a run nobody scheduled, and for an off task */
  planned: string | null;
  started: string | null;
  ended: string | null;
  /** whole minutes; a run still going counts up to now */
  minutes: number | null;
  /** what Claude was paid for this run (USD); null when nothing was */
  costUsd?: number | null;
  href: string;
}

export type TableRange = "today" | "yesterday" | "7d" | "custom";
export const RANGE_WORD: Record<TableRange, string> = { today: "اليوم", yesterday: "مبارح", "7d": "الأسبوع", custom: "مخصص" };
export const MAX_RANGE_DAYS = 31;

export interface TableWindow {
  range: TableRange;
  /** the keys of the first and the last working day (06:00 → 06:00, Amman) */
  from: string;
  to: string;
  bounds: { from: Date; to: Date };
}

/** `range=today|yesterday|7d|custom&from=&to=`: working days, the same as the board of «جدول اليوم». Anything unreadable is today. */
export function tableWindow(q: { range?: string | null; from?: string | null; to?: string | null }, now: Date): TableWindow {
  const today = workdayBounds(now).key;
  const make = (range: TableRange, from: string, to: string): TableWindow => ({ range, from, to, bounds: { from: workdayOf(from).from, to: workdayOf(to).to } });
  if (q.range === "yesterday") return make("yesterday", addDays(today, -1), addDays(today, -1));
  if (q.range === "7d") return make("7d", addDays(today, -6), today);
  if (q.range === "custom" && isKey(q.from) && isKey(q.to)) {
    let [from, to] = q.from <= q.to ? [q.from, q.to] : [q.to, q.from];
    const earliest = addDays(to, -(MAX_RANGE_DAYS - 1));
    if (from < earliest) from = earliest;
    return make("custom", from, to);
  }
  return make("today", today, today);
}

export type TableJob = ViewJob & {
  /** unanswered slots before this moment are not counted: the task did not exist, or had another time */
  since?: string | null;
};

const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", minute: "2-digit", hour12: false });
export const clockOf = (iso: string): string => CLOCK.format(new Date(iso));
/** «30/11 14:05» on the Amman clock */
export function stampOf(iso: string | null): string {
  if (!iso) return "—";
  const [, m, d] = ammanKey(new Date(iso)).split("-");
  return `${Number(d)}/${Number(m)} ${clockOf(iso)}`;
}
export function durationOf(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 1) return "أقل من دقيقة";
  const h = Math.floor(minutes / 60);
  return h ? `${h} س${minutes % 60 ? ` ${minutes % 60} د` : ""}` : `${minutes} د`;
}

/** Product and company names a sentence may carry in Latin letters. */
const NAMES_OK = /\b(Claude|Meta|OMS|Drive|Workspace|Telegram|TikTok|Google|Facebook|Instagram|WhatsApp|Chatwoot|Temu|X)\b/gi;

/** The text as a sentence for the owner, or null: it must be Arabic, with no key (a_b, a.b, a-b-c) and no English words. */
export function arabicOnly(text: string | null | undefined): string | null {
  const t = (text ?? "").split("\n")[0]!.trim();
  if (!t || !/[؀-ۿ]/.test(t)) return null;
  const rest = t.replace(NAMES_OK, "");
  if (/[A-Za-z]{2,}|[A-Za-z0-9]_[A-Za-z0-9]|\{|\}|=>/.test(rest)) return null;
  return t.length > 160 ? `${t.slice(0, 159)}…` : t;
}

/** The one line under a run that broke or stopped: the step's name and its reason. */
export function brokeLine(job: Pick<ViewJob, "graph">, run: Pick<ViewRun, "status" | "nodeStates" | "summary" | "endReason">): string {
  const states = Object.entries(run.nodeStates ?? {});
  const hit = states.find(([, s]) => s.status === "failed") ?? states.find(([, s]) => s.status === "approval" || s.status === "waiting" || s.status === "handoff");
  const step = hit ? arabicOnly(job.graph.nodes.find((n) => n.id === hit[0])?.label) : null;
  const why =
    arabicOnly(hit?.[1].error) ??
    arabicOnly(hit?.[1].note) ??
    arabicOnly(run.summary) ??
    (run.status === "lost" || run.endReason === "lost" ? "انقطع الخبر قبل ما تخلص" : hit?.[1].status === "approval" ? OWNER_WAIT_WORD : "ما انكتب سبب بالعربي — افتح التشغيل");
  return step ? `${step}: ${why}` : why;
}

export const missedLine = (graceMin: number): string => `ما وصل تسجيل خلال ${graceMin} دقيقة من موعدها`;

export interface TableInput {
  jobs: readonly TableJob[];
  runs: readonly ViewRun[];
  window: { bounds: { from: Date; to: Date } };
  now: Date;
  names: Names;
  /** may the person looking read what a run of this domain said? Without it the line under a broken run is left out */
  mayRead?: (domain: string) => boolean;
  /** the role looking: a row leads only to a page it may open (a viewer reads the result, not the job's own page) */
  role?: RoleKey | null;
}

const minutesBetween = (a: string, b: number) => Math.max(0, Math.floor((b - Date.parse(a)) / 60_000));

function rowOfRun(job: TableJob, run: ViewRun, planned: string | null, input: TableInput): TableRow {
  const word = stateOfRun(run, job.graph);
  const state: TableState =
    word === "done" ? "done" : word === "fail" || word === "lost" ? "broke" : word === "missed" ? "missed" : word === "run" ? "run" : word === "approval" ? "decision" : word === "stuck" || word === "queued" ? "wait" : word === "skipped" ? "skipped" : word === "laptop" ? "laptop" : "next";
  const who = whoIs(run.assignee ?? run.doneBy ?? job.assigneeKey, input.names);
  const never = state === "missed" || word === "queued";
  const started = never ? null : run.startedAt;
  const ended = never || state === "run" || state === "wait" || state === "decision" ? null : run.finishedAt;
  // a missed run says its own reason when it has one («ميوز ما استلم», why the routine was not reached)
  const own = state === "missed" ? arabicOnly(run.summary) : null;
  const line = state === "missed" ? (own && !own.startsWith("فاتت") ? own : missedLine(job.graceMin)) : (state === "broke" || state === "wait" || state === "decision") && word !== "queued" ? (!input.mayRead || input.mayRead(job.domain) ? brokeLine(job, run) : null) : null;
  return {
    id: run.id,
    jobKey: job.key,
    number: job.number,
    name: job.name,
    who: whoIs(job.assigneeKey, input.names),
    whoKey: job.assigneeKey,
    enabled: job.enabled,
    state,
    // a request nobody took yet waits for whoever it is open for, not for the owner
    word: word === "queued" ? wordOf("queued", who).word : state === "done" && isLateRun(run, job.graceMin) ? LATE_WORD : TABLE_WORD[state],
    broke: line,
    planned: planned ?? run.scheduledFor,
    started,
    ended,
    minutes: started && ended ? minutesBetween(started, Date.parse(ended)) : started && state === "run" ? minutesBetween(started, input.now.getTime()) : null,
    ...(run.costUsd ? { costUsd: run.costUsd } : {}),
    href: resultLinkFor(input.role ?? null, job.key, run.id),
  };
}

const blank = (job: TableJob, names: Names, role: RoleKey | null = null) => ({ jobKey: job.key, number: job.number, name: job.name, who: whoIs(job.assigneeKey, names), whoKey: job.assigneeKey, enabled: job.enabled, broke: null, started: null, ended: null, minutes: null, href: resultLinkFor(role, job.key, null) });

/** The rows of the window, oldest first; the switched-off tasks (one row each) after them, by number. */
export function buildRunTable(input: TableInput): TableRow[] {
  const on = input.jobs.filter((j) => j.enabled);
  const jobOf = new Map(on.map((j) => [j.key, j]));
  const runs = input.runs.filter((r) => jobOf.has(r.jobKey));
  const runOf = new Map(runs.map((r) => [r.id, r]));
  const lineJobs: LineJob[] = on.map((j) => ({ key: j.key, name: j.name, schedule: j.schedule, enabled: true, kind: j.kind, runsAt: j.runsAt, endsAt: j.endsAt, graceMin: j.graceMin, weekdays: j.weekdays, since: j.since ?? null, muted: jobStanding(j) !== "normal", ...(jobStanding(j) !== "normal" ? { mutedWhy: jobStanding(j) as "draft" | "unlinked" } : {}) }));
  const lineRuns: LineRun[] = runs.map((r) => ({ id: r.id, jobKey: r.jobKey, startedAt: r.startedAt, status: r.status, trigger: r.trigger, scheduledFor: r.scheduledFor, ...(failedForLaptop(r) ? { laptop: true } : {}) }));
  const line = dayLine(lineJobs, lineRuns, input.window.bounds, input.now);

  const rows: TableRow[] = [];
  for (const dot of line.dots) {
    const job = jobOf.get(dot.jobKey)!;
    const run = dot.runId ? runOf.get(dot.runId) : undefined;
    if (run) {
      rows.push(rowOfRun(job, run, run.trigger === "manual" ? null : dot.at, input));
      continue;
    }
    const state: TableState = dot.state === "missed" ? "missed" : dot.state === "unjudged" ? "unjudged" : "next";
    rows.push({ ...blank(job, input.names, input.role ?? null), id: `slot:${job.key}:${dot.at}`, state, word: state === "next" ? `${TABLE_WORD.next} ${clockOf(dot.at)}` : state === "unjudged" ? TABLE_WORD.unjudged : TABLE_WORD.missed, broke: state === "missed" ? missedLine(job.graceMin) : state === "unjudged" ? (dot.reason ?? null) : null, planned: dot.at });
  }
  const when = (r: TableRow) => r.planned ?? r.started ?? "";
  rows.sort((a, b) => when(a).localeCompare(when(b)) || (a.number ?? 9999) - (b.number ?? 9999));
  const off = input.jobs
    .filter((j) => !j.enabled)
    .sort((a, b) => (a.number ?? 9999) - (b.number ?? 9999))
    .map((j): TableRow => ({ ...blank(j, input.names, input.role ?? null), id: `off:${j.key}`, state: "off", word: TABLE_WORD.off, planned: null }));
  return [...rows, ...off];
}

export interface TableFilter {
  job?: string | null;
  who?: string | null;
  /** one state, or «problems» for broke · missed · waiting */
  state?: TableState | "problems" | null;
}

export const filterRows = (rows: readonly TableRow[], f: TableFilter): TableRow[] =>
  rows.filter((r) => (!f.job || r.jobKey === f.job) && (!f.who || r.whoKey === f.who) && (!f.state || (f.state === "problems" ? PROBLEMS.has(r.state) : r.state === f.state)));

/**
 * D197: the short table of the dashboard — every problem (broke · missed · waiting), what is running, the next few runs to come, and the last few that ended; the rest is one tap away
 * («كل الجدول»). The rows keep the order they came in; the switched-off tasks are left out. `hidden` is how many timed rows are not drawn.
 */
export function digestRows(rows: readonly TableRow[], opts: { coming?: number; recent?: number; problems?: number } = {}): { rows: TableRow[]; hidden: number } {
  const coming = opts.coming ?? 5;
  const recent = opts.recent ?? 10;
  const cap = opts.problems ?? 20;
  const timed = rows.filter((r) => r.state !== "off");
  const keep = new Set<string>();
  for (const r of timed.filter((x) => PROBLEMS.has(x.state)).slice(-cap)) keep.add(r.id);
  for (const r of timed) if (r.state === "run") keep.add(r.id);
  for (const r of timed.filter((x) => x.state === "next").slice(0, coming)) keep.add(r.id);
  for (const r of timed.filter((x) => x.state === "done" || x.state === "skipped").slice(-recent)) keep.add(r.id);
  const out = timed.filter((r) => keep.has(r.id));
  return { rows: out, hidden: timed.length - out.length };
}

export function countRows(rows: readonly TableRow[]): Record<TableState, number> {
  const out = Object.fromEntries(TABLE_STATES.map((s) => [s, 0])) as Record<TableState, number>;
  for (const r of rows) out[r.state]++;
  return out;
}

/** A cell a spreadsheet will read as text: quoted, and never starting a formula. */
const cell = (v: string): string => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

export function tableCsv(rows: readonly TableRow[]): string {
  const head = ["#", "المهمة", "مين", "فعّالة", "الحالة", "شو تعطّل", "الموعد", "البدء", "الانتهاء", "المدة", "كلفة Claude $"];
  const lines = rows.map((r) => [r.number === null ? "" : String(r.number), r.name, r.who, r.enabled ? "✓" : "✗ مطفية", r.word, r.broke ?? "", stampOf(r.planned), stampOf(r.started), stampOf(r.ended), durationOf(r.minutes), r.costUsd ? r.costUsd.toFixed(4) : ""]);
  // the mark at the start makes a spreadsheet read the Arabic as it is
  return `﻿${[head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}
