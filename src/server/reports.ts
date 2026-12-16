/**
 * The reports: what the jobs said when they finished (the `summary` and the full `report` of a run) and the periodic reports (morning ·
 * weekly · monthly). One row shape for the home page and «الشغل ← التقارير», one page per report.
 */
import { dayBounds } from "@/core/day";
import { isDemo } from "@/core/readiness";
import { readReportText } from "@/core/report-body";
import { isEmptyReportObject } from "@/core/report-empty";
import { isMoneyKey } from "@/core/redact-money";
import { runTextFor } from "@/core/run-access";
import { can } from "@/core/roles";
import { db } from "./db";
import { viewerRole } from "./redact";

export interface ReportRow {
  /** `run:<id>` or `report:<id>` */
  id: string;
  kind: "run" | "periodic";
  title: string;
  jobKey: string | null;
  jobNumber: number | null;
  domain: "ads" | "ops" | null;
  /** ok · failed · running · waiting … for a run; null for a periodic report */
  status: string | null;
  at: string;
  summary: string | null;
  /** there is a full text to open */
  hasFull: boolean;
  href: string;
  /** the run's report says nothing (every figure zero, every list empty) and it has no sentence either: «المهمة اشتغلت» is all there is */
  empty: boolean;
}

const PERIODIC_AR: Record<string, string> = { morning: "التقرير الصباحي", weekly: "التقرير الأسبوعي", monthly: "التقرير الشهري", messages_night: "حملات الرسائل بالليل" };
const clip = (s: string | null, n = 160) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);
export const reportHref = (id: string, base = "/tasks/results") => `${base}/${encodeURIComponent(id)}`;

/** A run whose report is a JSON value of the code with nothing in it, and which has no sentence of its own, has nothing to show (docs/rebuild-v6/02-screens.md §3.4). */
export function runReportIsEmpty(r: { summary: string | null; report: string | null }): boolean {
  if (r.summary?.trim()) return false;
  const read = readReportText(r.report);
  return read.kind === "none" || (read.kind === "value" && isEmptyReportObject(read.value));
}

/** Newest first. `jobKey` keeps one job's runs; `day` (an Amman calendar key) keeps one day. A demo site has none. `base` is the address the rows link under (the new place or the old one). */
export async function loadReports(opts: { limit?: number; jobKey?: string; domain?: "ads" | "ops"; day?: string; base?: string; /** T11 · D179: only the runs of these jobs (a country's jobs) */ jobKeys?: readonly string[]; /** T11: false leaves out the periodic reports (they belong to no job, so no country) */ periodic?: boolean } = {}): Promise<ReportRow[]> {
  if (isDemo(process.env)) return [];
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const range = opts.day ? dayBounds(opts.day) : null;
  const when = range ? { gte: range.from, lt: range.to } : undefined;
  const [runs, periodic] = await Promise.all([
    db.workflowRun.findMany({
      where: {
        OR: [{ summary: { not: null } }, { report: { not: null } }],
        ...(opts.jobKey || opts.domain || opts.jobKeys ? { workflow: { ...(opts.jobKey ? { key: opts.jobKey } : opts.jobKeys ? { key: { in: [...opts.jobKeys] } } : {}), ...(opts.domain ? { domain: opts.domain } : {}) } } : {}),
        ...(when ? { startedAt: when } : {}),
      },
      include: { workflow: { select: { key: true, name: true, number: true, domain: true } } },
      orderBy: { startedAt: "desc" },
      take: limit,
    }),
    opts.jobKey || opts.domain || opts.periodic === false ? Promise.resolve([]) : // U-07: only the reports for people (morning · weekly · monthly), and not an empty one — plan · attribution · analysis are the code's data, not something to read
    db.report.findMany({ where: { kind: { in: ["morning", "weekly", "monthly", "messages_night"] }, empty: false, ...(opts.day ? { forDate: new Date(`${opts.day}T00:00:00Z`) } : {}) }, orderBy: { forDate: "desc" }, take: limit }),
  ]);
  const rows: ReportRow[] = [
    ...runs.map((r) => ({ id: `run:${r.id}`, kind: "run" as const, title: r.workflow.name, jobKey: r.workflow.key, jobNumber: r.workflow.number, domain: r.workflow.domain === "ops" ? ("ops" as const) : ("ads" as const), status: r.status, at: r.startedAt.toISOString(), summary: r.summary, hasFull: !!r.report, href: reportHref(`run:${r.id}`, opts.base), empty: runReportIsEmpty(r) })),
    ...periodic.map((p) => ({ id: `report:${p.id}`, kind: "periodic" as const, title: PERIODIC_AR[p.kind] ?? p.kind, jobKey: null, jobNumber: null, domain: null, status: null, at: p.createdAt.toISOString(), summary: clip(p.text), hasFull: true, href: reportHref(`report:${p.id}`, opts.base), empty: false })),
  ];
  // a role sees the reports of the areas it may look at; the general ones (morning, weekly, monthly) carry profit, so they need `money.view`
  const role = await viewerRole();
  const mine = role ? rows.filter((r) => (r.kind === "periodic" ? can(role, "money.view") : can(role, r.domain === "ops" ? "ops.view" : "ads.view"))) : rows;
  // the summary line of a run is free text: without `money.view` the sentences with a spend, a cost, a profit or a price figure are left out
  return mine.map((r) => (r.kind === "run" ? { ...r, summary: clip(runTextFor(role, r.summary)) } : r)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export interface ReportDetail {
  id: string;
  title: string;
  jobKey: string | null;
  jobNumber: number | null;
  /** D341: the area the run belongs to (a periodic report has none) */
  domain: "ads" | "ops" | null;
  status: string | null;
  at: string;
  finishedAt: string | null;
  summary: string | null;
  /** the full text */
  text: string | null;
  metrics: { label: string; value: string }[];
  artifacts: { label: string; url: string | null; text: string | null }[];
}

/** One report by its id (`run:…` or `report:…`), or null. */
export async function getReport(id: string): Promise<ReportDetail | null> {
  if (isDemo(process.env)) return null;
  const m = /^(run|report):(.+)$/.exec(id);
  if (!m) return null;
  const role = await viewerRole();
  if (m[1] === "report") {
    if (role && !can(role, "money.view")) return null;
    const p = await db.report.findUnique({ where: { id: m[2]! } });
    return p ? { id, title: PERIODIC_AR[p.kind] ?? p.kind, jobKey: null, jobNumber: null, domain: null, status: null, at: p.createdAt.toISOString(), finishedAt: null, summary: null, text: p.text, metrics: [], artifacts: [] } : null;
  }
  const r = await db.workflowRun.findUnique({ where: { id: m[2]! }, include: { workflow: { select: { key: true, name: true, number: true, domain: true } } } });
  if (!r) return null;
  if (role && !can(role, r.workflow.domain === "ops" ? "ops.view" : "ads.view")) return null;
  const metrics = r.metrics && typeof r.metrics === "object" && !Array.isArray(r.metrics) ? Object.entries(r.metrics as Record<string, unknown>).filter(([label]) => !role || can(role, "money.view") || !isMoneyKey(label)).map(([label, value]) => ({ label, value: String(value) })) : [];
  const artifacts = Array.isArray(r.artifacts) ? (r.artifacts as { label?: string; url?: string; text?: string }[]).filter((a) => a?.label).map((a) => ({ label: runTextFor(role, String(a.label)) ?? "—", url: a.url ?? null, text: a.text ? runTextFor(role, a.text) : null })) : [];
  return { id, title: r.workflow.name, jobKey: r.workflow.key, jobNumber: r.workflow.number, domain: r.workflow.domain === "ops" ? "ops" : "ads", status: r.status, at: r.startedAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null, summary: runTextFor(role, r.summary), text: runTextFor(role, r.report), metrics, artifacts };
}
