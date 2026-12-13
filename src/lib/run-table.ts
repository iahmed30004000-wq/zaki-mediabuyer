/**
 * «جدول المهام», READ (audit A15, D126): the tasks, their runs of the window and who carries them — the rows the day board and «النتائج» read, no table of its own.
 * Two queries beside the jobs, whatever their number. The rows are made by src/core/run-table.ts. A demo site has no runs, so it has no table.
 */
import { buildRunTable, countRows, filterRows, tableWindow, TABLE_STATES, type TableJob, type TableRow, type TableState, type TableWindow } from "@/core/run-table";
import { canReadRunResult } from "@/core/run-access";
import { whoOptions, type Names } from "@/core/tasks-view";
import type { RoleKey } from "@/core/roles";
import { db } from "@/server/db";
import { directoryNames } from "@/server/directory";
import { readJobs, runsWhere } from "./tasks-view";

/** the most runs read for one window; more than this is said on the screen */
export const MAX_RUNS = 6000;

export interface RunTableQuery {
  tr?: string | null;
  tfrom?: string | null;
  tto?: string | null;
  tj?: string | null;
  tw?: string | null;
  ts?: string | null;
}

export interface RunTableView {
  demo: boolean;
  window: TableWindow;
  /** filtered by task, person and state; oldest first, the switched-off tasks last */
  rows: TableRow[];
  /** over the task and person filters, whatever state is picked */
  counts: Record<TableState, number>;
  job: string | null;
  who: string | null;
  state: TableState | "problems" | null;
  jobs: { key: string; label: string }[];
  people: { key: string; label: string }[];
  /** more runs than were read: the window should be narrower */
  cut: boolean;
}

const KEY = /^[a-z0-9][a-z0-9_-]{0,79}$/;

export async function loadRunTable(q: RunTableQuery, role: RoleKey | null, now = new Date(), country: string | null = null): Promise<RunTableView> {
  const window = tableWindow({ range: q.tr, from: q.tfrom, to: q.tto }, now);
  const job = q.tj && KEY.test(q.tj) ? q.tj : null;
  const who = q.tw && KEY.test(q.tw) ? q.tw : null;
  const state = q.ts === "problems" || (TABLE_STATES as readonly string[]).includes(q.ts ?? "") ? (q.ts as TableState | "problems") : null;
  const jobs = await readJobs({ country });
  const names = await directoryNames().catch(() => ({}) as Names);
  const people = whoOptions(jobs.jobs, [], names);
  const options = jobs.jobs.map((j) => ({ key: j.key, label: j.number === null ? j.name : `#${String(j.number).padStart(2, "0")} ${j.name}` }));
  const empty = { demo: jobs.demo, window, job, who, state, jobs: options, people, cut: false };
  if (jobs.demo) return { ...empty, rows: [], counts: countRows([]) };

  const { from, to } = window.bounds;
  const [stamps, runs] = await Promise.all([
    db.workflow.findMany({ where: { archivedAt: null, mergedInto: null }, select: { key: true, createdAt: true, scheduleChangedAt: true } }),
    runsWhere({ OR: [{ startedAt: { gte: from, lt: to } }, { scheduledFor: { gte: from, lt: to } }] }, MAX_RUNS + 1, jobs, role),
  ]);
  const since = new Map(stamps.map((s) => [s.key, (s.scheduleChangedAt && s.scheduleChangedAt > s.createdAt ? s.scheduleChangedAt : s.createdAt).toISOString()]));
  const rows = buildRunTable({
    jobs: jobs.jobs.map((j): TableJob => ({ ...j, since: since.get(j.key) ?? null })),
    runs: runs.slice(0, MAX_RUNS),
    window,
    now,
    names,
    mayRead: (domain) => canReadRunResult(role, domain),
    role,
  });
  const mine = filterRows(rows, { job, who });
  return { ...empty, rows: filterRows(mine, { state }), counts: countRows(mine), cut: runs.length > MAX_RUNS };
}
