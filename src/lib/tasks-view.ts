/**
 * THE TASKS PLACE, READ FROM THE DATABASE (v6 · P3, docs/rebuild-v6/02-screens.md §3): `loadNow()` (the lanes) · `dayBoard(day)` · `loadAll()` (the jobs and the people's tasks) ·
 * `loadResults()` · and the pages of one job and one run. A fixed number of queries whatever the number of jobs (W-20); everything that decides a word, a lamp or a lane is
 * in `src/core/tasks-view.ts` (pure) — this file only reads rows and hands them over. A demo site has the seeded jobs and no run.
 */
import { readCards, type ResultCard } from "@/core/result-cards";
import { telegramMessageUrl } from "@/core/telegram-link";
import { mergedLines, type MergedLine } from "@/core/job-map";
import { runDays } from "@/core/week";
import { cache } from "react";
import { addDays, ammanKey, eachDay } from "@/core/dates";
import type { BoardTask, TimelineRun } from "@/core/results-board";
import { GENERAL, needsCountry, placementOf, showsIn, type Placement } from "@/core/country-scope";
import { collapseDayItems, type CollapsedLine } from "@/core/day-collapse";
import { isDemo, missingGroups, integrationOf } from "@/core/readiness";
import { assigneeOfExecutor, stepOrder, GraphSchema, SEED_WORKFLOWS, type NodeStates, type WfGraph } from "@/core/workflow";
import { stepsAreInferred, isLiveRun, isUnconfirmed, isNoProof, stepLamp, runLamp } from "@/core/run-state";
import {
  buildAll, buildDayBoard, buildNow, stuckOf, stateOfRun, stepTimeWords, durationWords, runHref, resultLinkFor, sentenceOf, stripOf, whoOptions, whoIs, actionsFor,
  type AllGroup, type DayBoardData, type NowData, type NowLine, type StuckData, type ViewJob, type ViewRun, type ViewTask, type Names, type AllKind, type CardAction,
} from "@/core/tasks-view";
import type { StripStep } from "@/core/light-strip";
import { workdayBounds, workdayOf } from "@/core/timeline";
import type { JobDomain } from "@/core/jobs";
import { STATE_WORDS, type WordState } from "@/core/state-word";
import { fromApproval } from "@/core/inbox";
import { canReadRunResult, canSeeRunApproval, cardsFor, nodeStatesFor, runMetricsFor, runTextFor } from "@/core/run-access";
import { can, type RoleKey } from "@/core/roles";
import { lineChoiceOf, lineFilterOf, keysUnder, lineWordsByKey, type LineFilterView } from "@/core/business-lines";
import { loadLines } from "@/server/business-lines";
import { db } from "@/server/db";
import { viewerRole } from "@/server/redact";
import { directoryNames } from "@/server/directory";
import { loadReports, type ReportRow } from "@/server/reports";
import { loadAgentLinks } from "@/server/agent-link";
import { modeOf } from "@/core/job-mode";
import { isActiveJob, missingWords, sheetMissing } from "@/core/sheet-guard";
import { loadDay } from "./day-view";
import { loadJobs, type JobView } from "./jobs-view";

const HOUR = 3_600_000;
const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

// ───────────────────────────── the rows ─────────────────────────────

interface JobRow {
  /** T4 · D145: «viewer» or «executor» */
  mode?: string | null;
  /** «الأيام» as stored */
  week?: unknown;
  id: string;
  key: string;
  number: number | null;
  name: string;
  domain: string;
  kind: string;
  schedule: string | null;
  scheduleText: string | null;
  runsAt: Date | null;
  endsAt: Date | null;
  enabled: boolean;
  graceMin: number;
  assigneeKey: string | null;
  finishedAt: Date | null;
  /** when the job was made, and when its schedule last changed: a slot before the newer of the two was never expected (it is never «فاتت») */
  createdAt?: Date;
  scheduleChangedAt?: Date | null;
  /** one of the site's own recipes (it runs itself: a failed run is run again, not asked of an agent) */
  recipe?: string | null;
  /** T11 · D179 */
  countries?: string[] | null;
  /** v7 · 9-C */
  lines?: string[] | null;
  /** D221: the sheet's fields (absent in a row that does not carry them: the task is then not asked) */
  description?: string | null;
  rules?: string | null;
  resultTopic?: string | null;
  expectedMin?: number | null;
  /** D222: the file + tab of the sheet the result goes to */
  sheetTargets?: unknown;
  graph: unknown;
}

const EMPTY: WfGraph = { nodes: [], edges: [] };
const missingOfRow = (j: JobRow): string | null => {
  if (j.description === undefined && j.rules === undefined) return null;
  if (!isActiveJob({ enabled: j.enabled, finishedAt: j.finishedAt, archivedAt: null, recipe: j.recipe })) return null;
  return missingWords(sheetMissing({ description: j.description, rules: j.rules, resultTopic: j.resultTopic, expectedMin: j.expectedMin, countries: j.countries, sheetTargets: j.sheetTargets, graph: GraphSchema.safeParse(j.graph).data ?? null }));
};

const asJob = (j: JobRow, links?: ReadonlyMap<string, { linked: boolean }>): ViewJob => ({
  key: j.key,
  number: j.number,
  name: j.name,
  domain: j.domain === "ops" ? "ops" : "ads",
  kind: j.kind,
  schedule: j.schedule,
  scheduleText: j.scheduleText,
  runsAt: iso(j.runsAt),
  endsAt: iso(j.endsAt),
  enabled: j.enabled,
  graceMin: j.graceMin,
  assigneeKey: j.assigneeKey,
  finishedAt: iso(j.finishedAt),
  since: iso(j.scheduleChangedAt && j.createdAt && j.scheduleChangedAt > j.createdAt ? j.scheduleChangedAt : (j.createdAt ?? j.scheduleChangedAt ?? null)),
  ...(runDays(j.week) ? { weekdays: runDays(j.week) } : {}),
  ...(j.recipe ? { recipe: j.recipe } : {}),
  // D221: what the sheet of an ACTIVE task still lacks («ورقة ناقصة»); absent = complete (or not active)
  ...(missingOfRow(j) ? { sheetMissing: missingOfRow(j)! } : {}),
  countries: j.countries ?? [],
  lines: j.lines ?? [],
  mode: modeOf(j.mode),
  ...(j.assigneeKey && links?.get(j.assigneeKey)?.linked === false && !j.recipe ? { agentLinked: false } : {}),
  graph: GraphSchema.safeParse(j.graph).data ?? EMPTY,
});

/** The jobs that are not put away or merged (the demo: the seeded ones, with numbers and no run). */
export async function readJobs(opts: { country?: string | null; /** T11 · D180: only the jobs with no country (or two) — what waits in «بدها تحديد بلد» */ unplaced?: boolean } = {}): Promise<{ jobs: ViewJob[]; ids: Map<string, string>; demo: boolean }> {
  if (isDemo(process.env)) {
    const jobs = SEED_WORKFLOWS.map((s, i) => ({ key: s.key, number: i + 1, name: s.name, domain: "ads" as JobDomain, kind: "recurring", schedule: s.schedule, scheduleText: null, runsAt: null, endsAt: null, enabled: true, graceMin: 15, assigneeKey: assigneeOfExecutor(s.executor), finishedAt: null, graph: s.graph }));
    return { jobs, ids: new Map(jobs.map((j) => [j.key, j.key])), demo: true };
  }
  const rows = await db.workflow.findMany({ where: { archivedAt: null, mergedInto: null }, orderBy: [{ number: "asc" }, { name: "asc" }] });
  const links = await loadAgentLinks(rows.filter((r) => r.enabled && !r.recipe && r.wake !== "site_run" && r.assigneeKey).map((r) => r.assigneeKey!)).catch(() => new Map());
  const read = { jobs: rows.map((r) => asJob(r, links)), ids: new Map(rows.map((r) => [r.id, r.key])), demo: false };
  return opts.unplaced ? inScope(read, needsCountry) : opts.country ? inCountry(read, opts.country) : read;
}

/** T11 · D179: only the jobs that belong under the chosen country (a country shows its own; «عام» only what is written «عام»; what is not placed has its own list). Filters what is SHOWN, never what runs. */
export function inCountry<T extends { jobs: ViewJob[]; ids: Map<string, string> }>(read: T, choice: string): T {
  return inScope(read, (p) => showsIn(p, choice));
}

function inScope<T extends { jobs: ViewJob[]; ids: Map<string, string> }>(read: T, pick: (p: Placement) => boolean): T {
  const jobs = read.jobs.filter((j) => pick(placementOf(j.countries)));
  const keep = new Set(jobs.map((j) => j.key));
  return { ...read, jobs, ids: new Map([...read.ids].filter(([, key]) => keep.has(key))) };
}

interface RunRow {
  /** a Prisma decimal, or nothing */
  costUsd?: unknown;
  id: string;
  workflowId: string;
  ref: string;
  status: string;
  trigger: string;
  scheduledFor: Date | null;
  startedAt: Date;
  heartbeatAt: Date | null;
  finishedAt: Date | null;
  endReason: string | null;
  summary: string | null;
  doneBy: string | null;
  nodeStates: unknown;
}

const asRun = (r: RunRow, jobKey: string, assignee: string | null, role: RoleKey | null): ViewRun => ({
  id: r.id,
  jobKey,
  status: r.status,
  trigger: r.trigger,
  scheduledFor: iso(r.scheduledFor),
  startedAt: r.startedAt.toISOString(),
  heartbeatAt: iso(r.heartbeatAt),
  finishedAt: iso(r.finishedAt),
  endReason: r.endReason,
  summary: runTextFor(role, r.summary),
  doneBy: r.doneBy,
  ...(r.costUsd && (!role || can(role, "money.view")) ? { costUsd: Number(r.costUsd) } : {}),
  nodeStates: nodeStatesFor(role, (r.nodeStates as NodeStates) ?? {}),
  assignee,
});

/** Who each queued run's request is open for: `<job key>:<run ref>` → the assignee (one query). */
async function openRequests(): Promise<Map<string, string>> {
  const rows = await db.handoff.findMany({ where: { status: { in: ["open", "claimed"] }, runRef: { not: null } }, select: { workflowKey: true, runRef: true, assignee: true } });
  return new Map(rows.map((h) => [`${h.workflowKey}:${h.runRef}`, h.assignee]));
}

/** `role`: given (a role, or null for a job that reads everything) → used as it is; left out → the role of the request looking (a screen). A caller that saves what it reads (a step's report) must pass null, never leave it out. */
export async function runsWhere(where: object, take: number, jobs: { ids: Map<string, string> }, roleIn?: RoleKey | null): Promise<ViewRun[]> {
  const [rows, req, role] = await Promise.all([db.workflowRun.findMany({ where, orderBy: { startedAt: "desc" }, take }), openRequests(), roleIn === undefined ? viewerRole() : Promise.resolve(roleIn)]);
  return rows
    .filter((r) => jobs.ids.has(r.workflowId))
    .map((r) => {
      const key = jobs.ids.get(r.workflowId)!;
      return asRun(r, key, req.get(`${key}:${r.ref}`) ?? null, role);
    });
}

// ───────────────────────────── «هلق» ─────────────────────────────

/**
 * The lanes of «هلق»: the live runs, the ones that stopped in the last 24 hours, the missed slots of today's working day and the runs that finished in it — one query for
 * the runs, one for the open requests, one for the people's tasks. `taskKeys` is the scope of the person looking (`taskKeysFor`: null = everybody's).
 */
export async function loadNow(opts: { now?: Date; taskKeys?: string[] | null; /** T11 · D179: only what belongs under this country (or «عام») */ country?: string | null; /** T11 · D180: only the jobs that have no country yet */ unplaced?: boolean } = {}): Promise<NowData & { demo: boolean }> {
  return nowOf(await readNowRows(opts.now ?? new Date(), opts.taskKeys ?? null), { country: opts.country ?? null, unplaced: opts.unplaced ?? false });
}

/** What «هلق» reads, whatever country is chosen: every job, the runs of the last day and of today's working day, the people's tasks. The country is a filter of what is SHOWN (`nowOf`), never of what is read. */
interface NowRows {
  now: Date;
  names: Names;
  jobs: Awaited<ReturnType<typeof readJobs>>;
  runs: ViewRun[];
  tasks: ViewTask[];
}

async function readNowRows(now: Date, taskKeys: string[] | null): Promise<NowRows> {
  const bounds = workdayBounds(now);
  const names = await directoryNames().catch(() => ({}) as Names);
  const jobs = await readJobs();
  if (jobs.demo) return { now, names, jobs, runs: [], tasks: [] };
  const since = new Date(Math.min(now.getTime() - 24 * HOUR, bounds.from.getTime()));
  const [runs, tasks] = await Promise.all([
    runsWhere({ OR: [{ status: { in: ["queued", "running", "waiting"] } }, { startedAt: { gte: since } }, { scheduledFor: { gte: since } }] }, 800, jobs),
    db.task.findMany({ where: { archivedAt: null, status: { not: "done" }, dueAt: { not: null, lt: bounds.to }, ...(taskKeys ? { assignee: { in: taskKeys } } : {}) }, orderBy: { dueAt: "asc" }, take: 100 }),
  ]);
  return { now, names, jobs, runs, tasks: tasks.map(asTask) };
}

/** D197: the same rows seen under one country (or only what has none): filtered in memory, so «بانتظار قرارك» and the «بدها تحديد بلد» line do not read the database twice. */
function nowOf(rows: NowRows, opts: { country: string | null; unplaced: boolean }): NowData & { demo: boolean } {
  const { now, names } = rows;
  const jobs = rows.jobs.demo ? rows.jobs : opts.unplaced ? inScope(rows.jobs, needsCountry) : opts.country ? inCountry(rows.jobs, opts.country) : rows.jobs;
  if (jobs.demo) return { ...buildNow({ jobs: jobs.jobs, runs: [], tasks: [], names, now }), demo: true };
  const keys = new Set(jobs.jobs.map((j) => j.key));
  const mine = rows.tasks.filter((t) => (opts.unplaced ? needsCountry(placementOf(t.countries)) : !opts.country || showsIn(placementOf(t.countries), opts.country)));
  return { ...buildNow({ jobs: jobs.jobs, runs: rows.runs.filter((r) => keys.has(r.jobKey)), tasks: mine, names, now }), demo: false };
}

/**
 * What needs somebody (v6 · P5, the home's first section): the runs that wait, that stopped or were lost in the last day and that nothing answered, that nobody took, and the slots
 * missed today — the first two lanes of «هلق», one card each. `taskKeys` is the scope of the person looking (`taskKeysFor`). It reads what `loadNow` reads (and no more), so the
 * home and the tasks screen are one rule.
 */
export async function loadStuck(opts: { now?: Date; taskKeys?: string[] | null; country?: string | null; unplaced?: boolean } = {}): Promise<StuckData & { demo: boolean }> {
  const data = await loadNow(opts);
  return { ...stuckOf(data), demo: data.demo };
}

export interface HomeTasks {
  demo: boolean;
  /** the first section's runs */
  stuck: StuckData;
  /** the moments still to come today: how many in all, and the first ones (the lane's own limit) */
  upcoming: { total: number; lines: NowLine[] };
}

/** D197: the rows are read ONCE per request for a scope of people; «بانتظار قرارك» (a country) and the «بدها تحديد بلد» line (no country) each filter them in memory */
const homeRowsOf = cache((scope: string): Promise<NowRows> => readNowRows(new Date(), scope === "*" ? null : scope === "" ? [] : scope.split(",")));

const homeTasksOf = cache(async (scope: string, country: string, unplaced: boolean): Promise<HomeTasks> => {
  const data = nowOf(await homeRowsOf(scope), { country: country || null, unplaced });
  const lane = data.lanes.find((l) => l.key === "upcoming");
  return { demo: data.demo, stuck: stuckOf(data), upcoming: { total: lane?.total ?? 0, lines: lane?.lines ?? [] } };
});

/** What the home needs from the tasks place: the stopped runs and what comes today. Read ONCE per request however many sections ask (`cache`). */
export const loadHomeTasks = (taskKeys: string[] | null, opts: { country?: string | null; unplaced?: boolean } = {}): Promise<HomeTasks> => homeTasksOf(taskKeys === null ? "*" : taskKeys.join(","), opts.country ?? "", opts.unplaced ?? false);

const asTask = (t: { id: string; title: string; assignee: string | null; status: string; dueAt: Date | null; priority: string; countries?: string[] | null }): ViewTask => ({ id: t.id, title: t.title, assignee: t.assignee, status: t.status, dueAt: iso(t.dueAt), priority: t.priority, countries: t.countries ?? [] });

// ───────────────────────────── «جدول اليوم» ─────────────────────────────

export interface DayBoardView extends DayBoardData {
  demo: boolean;
  today: string;
  /** what was done in this working day, the same line folded: «104 فيديو انرفعوا لميتا» */
  done: CollapsedLine[];
  /** the filters that are on, and the choices */
  who: { key: string; label: string }[];
}

/** The board of a working day (06:00 → 06:00): every moment of every job with its one word, then what was done in the same hours, the same line said once. */
export async function dayBoard(day: string, opts: { now?: Date; who?: string | null; domain?: JobDomain | null; /** T11 · D179 */ country?: string | null } = {}): Promise<DayBoardView> {
  const now = opts.now ?? new Date();
  const bounds = workdayOf(day);
  const names = await directoryNames().catch(() => ({}) as Names);
  const jobs = await readJobs({ country: opts.country ?? null });
  const filter = { who: opts.who ?? null, domain: opts.domain ?? null };
  const who = whoOptions(jobs.jobs, [], names);
  const today = workdayBounds(now).key;
  if (jobs.demo) {
    const board = buildDayBoard({ jobs: jobs.jobs, runs: [], bounds, now, names, filter });
    return { ...board, demo: true, today, done: [], who };
  }
  const [runs, data] = await Promise.all([
    runsWhere({ OR: [{ startedAt: { gte: bounds.from, lt: bounds.to } }, { scheduledFor: { gte: bounds.from, lt: bounds.to } }] }, 1500, jobs),
    loadDay(day, now, { workday: true, role: await viewerRole() }),
  ]);
  const board = buildDayBoard({ jobs: jobs.jobs, runs, bounds, now, names, filter });
  // what was done: the lines of the day — the run lines are the board's, so they are not said twice
  const done = collapseDayItems(data.done.flatMap((g) => g.items).filter((i) => i.kind !== "run"));
  return { ...board, demo: false, today, done, who };
}

// ───────────────────────────── «كل المهام» ─────────────────────────────

export interface AllView {
  demo: boolean;
  /** v7 · 9-C: the box of the lines (folded in memory from the one read of the jobs, over every job whatever the country); null in the demo or when the lines could not be read */
  lineFilter: LineFilterView | null;
  groups: AllGroup[];
  who: { key: string; label: string }[];
  /** how many pairs look like one job written twice (the button «نظّف المكرّر» shows when there are) */
  duplicates: number;
  total: number;
  /** the jobs that were merged into another: their number stays, the line says «مدموجة بـ#X» (T6 · D156) */
  merged: MergedLine[];
}

export async function loadAll(opts: { now?: Date; kind?: AllKind | null; who?: string | null; taskKeys?: string[] | null; duplicates?: number; /** T11 · D179: only what belongs under this country (or «عام» = what is written `all`); what is not placed is in `loadUnplaced` */ country?: string | null; /** v7 · 9-C: `?line=` — a line key or «none» */ line?: string | null; /** the owner sees the counts and the lines with no work */ owner?: boolean } = {}): Promise<AllView> {
  const now = opts.now ?? new Date();
  // the lines are read once (small and steady, cached) together with the names and the jobs; the counts are folded over ALL the jobs, whatever the country and the other filters («بكل البلدان»)
  const [names, read, lineRows] = await Promise.all([directoryNames().catch(() => ({}) as Names), readJobs(), isDemo(process.env) ? Promise.resolve(null) : loadLines().catch(() => null)]);
  const choice = opts.country && !read.demo ? opts.country : null;
  const jobs = choice ? inCountry(read, choice) : read;
  const last = new Map<string, Pick<ViewRun, "status" | "nodeStates">>();
  const newestAt = new Map<string, number>();
  let tasks: ViewTask[] = [];
  if (!jobs.demo) {
    const ids = [...jobs.ids.keys()];
    const newest = ids.length ? await db.workflowRun.groupBy({ by: ["workflowId"], where: { workflowId: { in: ids } }, _max: { startedAt: true } }) : [];
    const lasts = newest.length ? await db.workflowRun.findMany({ where: { OR: newest.filter((n) => n._max.startedAt).map((n) => ({ workflowId: n.workflowId, startedAt: n._max.startedAt as Date })) } }) : [];
    for (const r of lasts) {
      const key = jobs.ids.get(r.workflowId);
      // two runs started in the same instant: the one written last is the last
      if (key && r.createdAt.getTime() >= (newestAt.get(key) ?? 0)) {
        newestAt.set(key, r.createdAt.getTime());
        last.set(key, { status: r.status, nodeStates: (r.nodeStates as unknown as NodeStates) ?? {} });
      }
    }
    // a line chosen hides the people's tasks (they carry no line): they are not even read
    const lineChosen = !!lineRows && lineChoiceOf(opts.line, lineRows).kind !== "all";
    const rows = lineChosen ? [] : await db.task.findMany({ where: { archivedAt: null, status: { not: "done" }, ...(opts.taskKeys ? { assignee: { in: opts.taskKeys } } : {}) }, orderBy: { dueAt: "asc" }, take: 300 });
    tasks = rows.map(asTask).filter((t) => !choice || showsIn(placementOf(t.countries), choice));
  }
  const lineFilter = lineRows && !read.demo ? lineFilterOf(read.jobs, lineRows, { owner: !!opts.owner, chosen: lineChoiceOf(opts.line, lineRows) }) : null;
  const only = lineRows && lineFilter ? keysUnder(jobs.jobs, lineRows, lineFilter.chosen) : null;
  const groups = buildAll({ jobs: jobs.jobs, last, tasks, names, now, filter: { kind: opts.kind ?? null, who: opts.who ?? null }, ...(lineRows && !read.demo ? { lineWords: lineWordsByKey(jobs.jobs, lineRows) } : {}), ...(only ? { only } : {}) });
  const mergedRows = jobs.demo ? [] : await db.workflow.findMany({ select: { key: true, number: true, name: true, mergedInto: true, countries: true } });
  // the lines are worked out over ALL the rows (a job merged into one of another country still says where it went); the choice only picks which lines show
  const shownKeys = choice ? new Set(mergedRows.filter((m) => showsIn(placementOf(m.countries), choice)).map((m) => m.key)) : null;
  const merged = mergedLines(mergedRows).filter((m) => !shownKeys || shownKeys.has(m.key));
  return { demo: jobs.demo, lineFilter, groups, who: whoOptions(jobs.jobs, tasks, names), duplicates: opts.duplicates ?? 0, total: jobs.jobs.length + tasks.length, merged };
}

/** One thing that waits for a country: a job (its key) or a person's task (its id), and why («فاضية» / «مكتوب إلها أكتر من بلد»). Never placed by a guess. */
export interface UnplacedRow {
  type: "job" | "task";
  key: string;
  number: number | null;
  name: string;
  /** what is written now (codes), as it is */
  countries: string[];
  why: "empty" | "many";
  who: string;
}

/** «بدها تحديد بلد»: every job and every open person's task whose countries are empty or name two or more. Read-only: the owner places them one by one or all at once. */
export async function loadUnplaced(opts: { taskKeys?: string[] | null } = {}): Promise<UnplacedRow[]> {
  const read = await readJobs();
  if (read.demo) return [];
  const names = await directoryNames().catch(() => ({}) as Names);
  const out: UnplacedRow[] = [];
  const consider = (p: Placement, row: Omit<UnplacedRow, "why">) => void (p.kind === "unset" ? out.push({ ...row, why: p.why }) : undefined);
  for (const j of read.jobs) consider(placementOf(j.countries), { type: "job", key: j.key, number: j.number, name: j.name, countries: j.countries ?? [], who: j.assigneeKey ? (names[j.assigneeKey] ?? j.assigneeKey) : "—" });
  const rows = await db.task.findMany({ where: { archivedAt: null, status: { not: "done" }, ...(opts.taskKeys ? { assignee: { in: opts.taskKeys } } : {}) }, orderBy: { dueAt: "asc" }, take: 300 });
  for (const t of rows.map(asTask)) consider(placementOf(t.countries), { type: "task", key: t.id, number: null, name: t.title, countries: t.countries ?? [], who: t.assignee ? (names[t.assignee] ?? t.assignee) : "—" });
  return out;
}

// ───────────────────────────── «النتائج» ─────────────────────────────

export interface ResultsView {
  demo: boolean;
  rows: (ReportRow & { count: number })[];
  /** reports with nothing in them that are not shown, and why */
  hidden: number;
  hiddenWhy: string | null;
}

/** The results, newest first. A run that said nothing (an empty report) is not listed — it is counted in one line at the end; the same result twice in a row is one line with a count. */
export async function loadResults(opts: { limit?: number; jobKey?: string; domain?: "ads" | "ops"; day?: string; /** T11 · D179: only the results of the jobs under this country; the periodic reports (morning · weekly · monthly) belong to no job, so they show under «عام» only */ country?: string | null } = {}): Promise<ResultsView> {
  if (isDemo(process.env)) return { demo: true, rows: [], hidden: 0, hiddenWhy: null };
  const keys = opts.country ? (await readJobs({ country: opts.country })).jobs.map((j) => j.key) : null;
  const all = await loadReports({ limit: opts.limit ?? 60, base: "/tasks/results", ...(opts.jobKey ? { jobKey: opts.jobKey } : {}), ...(opts.domain ? { domain: opts.domain } : {}), ...(opts.day ? { day: opts.day } : {}), ...(keys ? { jobKeys: keys, periodic: opts.country === GENERAL } : {}) });
  const shown = all.filter((r) => !r.empty);
  const emptyPeriodic = opts.jobKey || opts.domain || opts.day || (opts.country && opts.country !== GENERAL) ? 0 : await db.report.count({ where: { kind: { in: ["morning", "weekly", "monthly", "messages_night"] }, empty: true } });
  const hidden = all.length - shown.length + emptyPeriodic;
  // the same job saying the same thing twice in a row is ONE line with a count (the list is newest first)
  const rows: (ReportRow & { count: number })[] = [];
  for (const r of shown) {
    const prev = rows[rows.length - 1];
    if (prev && prev.kind === "run" && r.kind === "run" && prev.jobKey === r.jobKey && prev.status === r.status && (prev.summary ?? "") === (r.summary ?? "") && r.summary) prev.count++;
    else rows.push({ ...r, count: 1 });
  }
  const metaOff = missingGroups(integrationOf("meta")).length > 0;
  return { demo: false, rows, hidden, hiddenWhy: hidden > 0 && metaOff ? "لأنو ميتا مش مربوطة" : null };
}

// ───────────────────────────── the results board (D239 · 09 §3) ─────────────────────────────

/** How many days back the board looks for a task's latest run (a task with none in these days is not on the board — it is in «كل المهام»). */
export const BOARD_LOOKBACK_DAYS = 7;
const BOARD_RUN_CEILING = 1500;

export interface BoardData {
  demo: boolean;
  tasks: BoardTask[];
  /** every run read, for the timeline (summaries only for a role that may read the result); empty unless `withTimeline` */
  runs: TimelineRun[];
  days: string[];
  lookbackDays: number;
  /** the read hit its ceiling: older runs of the week are missing (the timeline's counts are then at least these) */
  truncated: boolean;
}

/**
 * Every task once with its latest run, its decision flag, its cards and the lamps of its last seven runs. Two small reads of the runs: ONE light read (no report, no numbers, no steps, no cards: a row's report is up to 6,000 characters)
 * for the lamps and the timeline, and one for the heavy columns of the LATEST run of each task only; plus the live runs on their own (so a long-waiting run is never cut by the ceiling), the open decisions and the open requests.
 * A result is read only by a role that holds the task's area (as everywhere else); a role that may not sees the card without its line and cards.
 */
export async function loadBoard(opts: { country?: string | null; domain?: "ads" | "ops"; role: RoleKey | null; now?: Date; withTimeline?: boolean }): Promise<BoardData> {
  const now = opts.now ?? new Date();
  const days = eachDay(addDays(ammanKey(now), -(BOARD_LOOKBACK_DAYS - 1)), ammanKey(now));
  if (isDemo(process.env)) return { demo: true, tasks: [], runs: [], days, lookbackDays: BOARD_LOOKBACK_DAYS, truncated: false };
  const read = await readJobs(opts.country ? { country: opts.country } : {});
  const jobs = read.jobs.filter((j) => (opts.domain ? j.domain === opts.domain : true));
  const idToKey = read.ids;
  const ids = jobs.map((j) => [...idToKey].find(([, k]) => k === j.key)?.[0]).filter((x): x is string => !!x);
  const since = new Date(now.getTime() - BOARD_LOOKBACK_DAYS * 86_400_000);
  const [recent, live, req, decisions, names] = await Promise.all([
    ids.length ? db.workflowRun.findMany({ where: { workflowId: { in: ids }, startedAt: { gte: since } }, orderBy: { startedAt: "desc" }, take: BOARD_RUN_CEILING, select: { id: true, workflowId: true, status: true, startedAt: true, summary: true } }) : Promise.resolve([]),
    ids.length ? db.workflowRun.findMany({ where: { workflowId: { in: ids }, status: { in: ["queued", "running", "waiting"] } }, orderBy: { startedAt: "desc" }, take: 200, select: { id: true, workflowId: true, status: true, startedAt: true, summary: true } }) : Promise.resolve([]),
    openRequests(),
    db.approval.findMany({ where: { status: { in: ["pending", "postponed"] }, workflowKey: { not: null } }, select: { workflowKey: true } }),
    directoryNames().catch(() => ({}) as Names),
  ]);
  const seen = new Set<string>();
  const light = [...recent, ...live].filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  const byKey = new Map<string, typeof light>();
  for (const r of light) {
    const k = idToKey.get(r.workflowId);
    if (!k) continue;
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }
  const latestIds = [...byKey.values()].map((l) => l[0]!.id);
  const heavy = new Map(
    (latestIds.length
      ? await db.workflowRun.findMany({ where: { id: { in: latestIds } }, select: { id: true, ref: true, trigger: true, scheduledFor: true, heartbeatAt: true, finishedAt: true, endReason: true, doneBy: true, nodeStates: true, cards: true } })
      : []
    ).map((r) => [r.id, r]),
  );
  const waits = new Set(decisions.map((d) => d.workflowKey));
  const timeline: TimelineRun[] = [];
  const tasks: BoardTask[] = jobs.map((j) => {
    const mine = byKey.get(j.key) ?? []; // newest first
    const seeResult = canReadRunResult(opts.role, j.domain);
    const latest = mine[0];
    const h = latest ? heavy.get(latest.id) : undefined;
    const view = latest && h ? asRun({ ...latest, ...h, costUsd: null }, j.key, req.get(`${j.key}:${h.ref}`) ?? null, opts.role) : null;
    if (opts.withTimeline) for (const r of mine) timeline.push({ id: r.id, jobKey: j.key, jobName: j.name, status: r.status, startedAt: r.startedAt.toISOString(), summary: seeResult ? runTextFor(opts.role, r.summary) : null, href: resultLinkFor(opts.role, j.key, r.id) });
    return {
      key: j.key,
      name: j.name,
      number: j.number ?? null,
      domain: j.domain,
      graceMin: j.graceMin,
      run:
        latest && view
          ? { id: latest.id, state: stateOfRun(view, j.graph), status: latest.status, startedAt: view.startedAt, finishedAt: view.finishedAt, summary: seeResult ? view.summary : null, who: whoIs(view.doneBy ?? view.assignee ?? j.assigneeKey, names), cards: seeResult ? cardsFor(opts.role, readCards(h?.cards)) : [] }
          : null,
      openDecision: waits.has(j.key),
      lamps: mine.slice(0, 7).map((r) => runLamp(r)).reverse(),
      href: resultLinkFor(opts.role, j.key, latest?.id ?? null),
    };
  });
  return { demo: false, tasks, runs: opts.withTimeline ? timeline.sort((a, b) => b.startedAt.localeCompare(a.startedAt)) : [], days, lookbackDays: BOARD_LOOKBACK_DAYS, truncated: recent.length >= BOARD_RUN_CEILING };
}

// ───────────────────────────── the page of a run ─────────────────────────────

export interface RunStepView extends StripStep {
  n: number;
  title: string;
  note: string | null;
  /** D209 · ج: what the agent gave to show the step really happened (a link, a number, a sentence) */
  proof: string | null;
  time: string | null;
  error: string | null;
  /** the step is in the states of the run but not in the steps of the job any more */
  removed: boolean;
  /** the id of the decision that waits on this step (its card is drawn inside the step) */
  approvalId: string | null;
  /** the step the buttons «أعد المحاولة»/«تخطّى» are about */
  needsHelp: boolean;
}

export interface RunPageData {
  job: ViewJob & { id: string; domainLabel: string };
  run: ViewRun & { ref: string; metrics: Record<string, unknown> | null; artifacts: { label: string; url?: string; text?: string }[]; report: string | null; graphVersion: number | null };
  state: WordState;
  word: string;
  sentence: string;
  who: string;
  steps: RunStepView[];
  inferred: boolean;
  actions: CardAction[];
  live: boolean;
  duration: string | null;
  /** this role may not read the result of the job (its area is not theirs): the summary, report, numbers and links are empty */
  resultHidden: boolean;
  /** D239: the run's result as cards (08) — empty when the run sent none, or the role may not read the result */
  cards: ResultCard[];
  /** D238: the link to the Telegram message this run's result was posted in — null when it was not posted (or Telegram never said where): never a guess */
  telegramUrl: string | null;
  approvals: { id: string; title: string; why: string; numbers: { label: string; value: string }[]; options: { key: string; label: string }[]; amount: number | null; urgency: "red" | "orange" | "yellow"; kind: string | null; source: string; workflowKey: string | null; expiresAt: string | null; postponedUntil: string | null; createdAt: string; nodeId: string | null; analysis: Record<string, unknown> | null }[];
}

/**
 * One run: the rope drawn from the steps it BEGAN with (its own version), every state exactly as it was stored, the sentence, the decisions that wait on its steps. Null: no such run.
 * `role` is who is looking (null: a job or a test). As on the results screen, the result needs the area of the job, the money numbers need `money.view`, and a decision needs the inbox.
 */
export async function loadRunPage(key: string, runId: string, role: RoleKey | null, now = new Date()): Promise<RunPageData | null> {
  if (isDemo(process.env)) return null;
  const job = await db.workflow.findUnique({ where: { key } });
  if (!job) return null;
  const run = await db.workflowRun.findFirst({ where: { id: runId, workflowId: job.id } });
  if (!run) return null;
  const names = await directoryNames().catch(() => ({}) as Names);
  const jobView = asJob(job);
  let graph = jobView.graph;
  if (run.graphVersion != null && run.graphVersion !== job.version) {
    const v = await db.workflowVersion.findUnique({ where: { workflowId_version: { workflowId: job.id, version: run.graphVersion } } });
    const g = v ? GraphSchema.safeParse(v.graph) : null;
    if (g?.success) graph = g.data;
  }
  const seeResult = canReadRunResult(role, jobView.domain);
  const [req, approvalRows, posted] = await Promise.all([
    openRequests(),
    db.approval.findMany({ where: { workflowKey: key, runRef: run.ref, status: { in: ["pending", "postponed"] } }, orderBy: { createdAt: "asc" } }),
    // D238: where this run's result was posted on Telegram (only for a role that may read the result)
    seeResult ? db.topicDelivery.findMany({ where: { ref: { in: [`r:${run.id}`, `s:${key}:${run.ref}`] }, status: "sent" }, orderBy: { sentAt: "desc" } }).catch(() => []) : Promise.resolve([]),
  ]);
  const mapped = approvalRows.map((a) => ({
    id: a.id,
    title: a.title,
    why: a.why,
    numbers: (a.numbers as { label: string; value: string }[] | null) ?? [],
    options: (a.options as { key: string; label: string }[] | null) ?? [],
    amount: a.amount === null ? null : Number(a.amount),
    urgency: (a.urgency === "red" || a.urgency === "yellow" ? a.urgency : "orange") as "red" | "orange" | "yellow",
    kind: a.kind,
    source: a.source,
    workflowKey: a.workflowKey,
    expiresAt: iso(a.expiresAt),
    postponedUntil: iso(a.postponedUntil),
    createdAt: a.createdAt.toISOString(),
    nodeId: a.nodeId,
    analysis: (a.analysis as Record<string, unknown> | null) ?? null,
  }));
  // a decision belongs to the inbox: it is drawn here only for a role whose inbox holds its area (the same filter as the inbox itself) AND who may read this job's area — its numbers are the job's numbers
  const approvals = seeResult ? mapped.filter((a) => canSeeRunApproval(role, fromApproval({ ...a, analysis: a.analysis as { text?: string } | null }).domain)) : [];
  const v = asRun(run, key, req.get(`${key}:${run.ref}`) ?? null, role);
  const states = v.nodeStates;
  const forRun = { ...jobView, graph };
  const state = stateOfRun(v, graph);
  const approvalOf = new Map(approvals.filter((a) => a.nodeId).map((a) => [a.nodeId as string, a.id]));
  const order = stepOrder(graph).filter((n) => n.type !== "trigger" && !n.disabled);
  const known = new Set(order.map((n) => n.id));
  const steps: RunStepView[] = order.map((n, i) => {
    const s = states[n.id];
    const strip = stripOf(forRun, v)[i]!;
    return {
      ...strip,
      n: i + 1,
      title: n.label,
      note: s?.note ?? null,
      proof: s?.proof ?? null,
      time: stepTimeWords(s?.startedAt, s?.endedAt),
      error: s?.error ?? null,
      removed: false,
      approvalId: approvalOf.get(n.id) ?? null,
      needsHelp: s?.status === "failed" || s?.status === "approval" || s?.status === "handoff",
    };
  });
  // a step the run reported that the job does not have: shown as removed, with its own state, never dropped (§14)
  let extra = steps.length;
  for (const [id, s] of Object.entries(states)) {
    if (known.has(id) || !s) continue;
    extra++;
    steps.push({ id, n: extra, title: "خطوة انشالت من المهمة", lamp: stepLamp(s), ...(s.inferred ? { inferred: true } : {}), ...(isUnconfirmed(s) ? { unconfirmed: true } : {}), ...(isNoProof(s) ? { noProof: true } : {}), note: s.note ?? null, proof: s.proof ?? null, time: stepTimeWords(s.startedAt, s.endedAt), error: s.error ?? null, removed: true, approvalId: null, needsHelp: false });
  }
  const metrics = run.metrics && typeof run.metrics === "object" && !Array.isArray(run.metrics) ? (run.metrics as Record<string, unknown>) : null;
  const telegramUrl = posted.map((d) => telegramMessageUrl(d.chatId, d.threadId, d.messageId)).find((u): u is string => !!u) ?? null;
  const artifacts = Array.isArray(run.artifacts) ? (run.artifacts as { label?: string; url?: string; text?: string }[]).filter((a) => a?.label).map((a) => ({ label: String(a.label), ...(a.url ? { url: a.url } : {}), ...(a.text ? { text: a.text } : {}) })) : [];
  return {
    job: { ...jobView, id: job.id, domainLabel: jobView.domain === "ops" ? "فريق وتشغيل" : "إعلانات" },
    run: { ...v, summary: seeResult ? runTextFor(role, v.summary) : null, ref: run.ref, metrics: seeResult ? runMetricsFor(role, metrics) : null, artifacts: seeResult ? artifacts.map((a) => ({ ...a, label: runTextFor(role, a.label) ?? "—", ...(a.text ? { text: runTextFor(role, a.text) ?? "" } : {}) })) : [], report: seeResult ? runTextFor(role, run.report) : null, graphVersion: run.graphVersion },
    state,
    word: STATE_WORDS[state].word,
    sentence: sentenceOf(forRun, v, names, now),
    who: names[v.assignee ?? v.doneBy ?? job.assigneeKey ?? ""] ?? (v.assignee ?? v.doneBy ?? job.assigneeKey ?? "بلا مسؤول"),
    steps,
    inferred: stepsAreInferred(v),
    actions: actionsFor(state, { recipe: !!jobView.recipe }),
    live: isLiveRun(run.status),
    duration: durationWords(v.startedAt, v.finishedAt),
    resultHidden: !seeResult,
    cards: seeResult ? cardsFor(role, readCards(run.cards)) : [],
    telegramUrl,
    approvals,
  };
}

// ───────────────────────────── the page of a job ─────────────────────────────

export interface JobRunLine {
  id: string;
  state: WordState;
  steps: StripStep[];
  word: string;
  startedAt: string;
  duration: string | null;
  line: string | null;
  href: string;
  summary: string | null;
}

/** The last runs of a job (10), each as a small rope, its word, how long it took and its one line. */
export async function loadJobRuns(job: ViewJob, jobId: string, now = new Date(), limit = 10, role: RoleKey | null): Promise<{ runs: JobRunLine[]; live: ViewRun | null; names: Names }> {
  const [rows, names] = await Promise.all([db.workflowRun.findMany({ where: { workflowId: jobId }, orderBy: { startedAt: "desc" }, take: limit }), directoryNames().catch(() => ({}) as Names)]);
  const req = await openRequests();
  const runs = rows.map((r) => asRun(r, job.key, req.get(`${job.key}:${r.ref}`) ?? null, role));
  const lines: JobRunLine[] = runs.map((r) => {
    const state = stateOfRun(r, job.graph);
    return { id: r.id, state, steps: stripOf(job, r), word: STATE_WORDS[state].word, startedAt: r.startedAt, duration: durationWords(r.startedAt, r.finishedAt), line: state === "done" ? (runTextFor(role, r.summary)?.split(/\r?\n/)[0]?.slice(0, 90) ?? null) : sentenceOf(job, r, names, now), href: runHref(job.key, r.id), summary: runTextFor(role, r.summary) };
  });
  const live = runs.find((r) => isLiveRun(r.status)) ?? null;
  return { runs: lines, live, names };
}

export interface JobPageData {
  job: JobView;
  view: ViewJob;
  runs: JobRunLine[];
  /** the run that is going now (queued · running · waiting), if any */
  live: { id: string; state: WordState; sentence: string; steps: StripStep[]; actions: CardAction[] } | null;
  /** the last finished run, when nothing is going */
  last: JobRunLine | null;
  /** the people and agents the job's requests can be handed to */
  names: Names;
}

/** What the page of a job needs: its view (the same one the old map reads), its last ten runs as small ropes, and — when one is going — that run with its sentence and its buttons. Null: no such job. */
export async function loadJobPage(key: string, now: Date, role: RoleKey | null): Promise<JobPageData | null> {
  const { jobs, demo } = await loadJobs(now);
  const job = jobs.find((j) => j.key === key);
  if (!job) return null;
  const view: ViewJob = { key: job.key, number: job.number, name: job.name, domain: job.domain, kind: job.kind, schedule: null, scheduleText: null, runsAt: null, endsAt: null, enabled: job.enabled, graceMin: job.graceMin, assigneeKey: job.assigneeKey, ...(job.recipe ? { recipe: job.recipe } : {}), graph: job.graph };
  if (demo) return { job, view, runs: [], live: null, last: null, names: {} };
  const row = await db.workflow.findUnique({ where: { key }, select: { id: true } });
  if (!row) return null;
  const { runs, live, names } = await loadJobRuns(view, row.id, now, 10, role);
  const liveRun = live ? { id: live.id, state: stateOfRun(live, view.graph), sentence: sentenceOf(view, live, names, now), steps: stripOf(view, live), actions: actionsFor(stateOfRun(live, view.graph), { recipe: !!job.recipe }) } : null;
  return { job, view, runs, live: liveRun, last: liveRun ? null : (runs[0] ?? null), names };
}

export { ammanKey };
