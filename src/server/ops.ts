/**
 * THE OPERATIONS SCREENS' DATA (docs/rebuild/06-dashboards.md §4): the numbers of the confirmation team (`PersonDay`), a job's own metric day by day
 * (`metricSeries`), and the owner's limits for the flags (`ops.rules`). Read only; nothing here writes an order or a shipment.
 */
import { MAX_PERIOD_DAYS } from "@/core/compare";
import { ammanKey, addDays, daysBetween } from "@/core/dates";
import { isDemo } from "@/core/readiness";
import { median, noAnswerRate, personFlag, readOpsRules, teamRate, type OpsRules, type PersonFlag } from "@/core/ops";
import { db } from "./db";
import { memo } from "./memo";
import { directoryNames } from "./directory";
import { getSetting } from "./settings";

export interface SeriesPoint {
  day: string;
  value: number | null;
}

/** A job's metric for each of the last `days` Amman days: the value of the LAST run of that day that carried it, else null (no guess). Oldest first. */
export async function metricSeries(jobKey: string, key: string, days: number, now = new Date()): Promise<SeriesPoint[]> {
  const today = ammanKey(now);
  const first = addDays(today, -(days - 1));
  const out: SeriesPoint[] = Array.from({ length: days }, (_, i) => ({ day: addDays(first, i), value: null }));
  if (isDemo(process.env)) return out;
  const since = new Date(`${first}T00:00:00Z`);
  since.setUTCHours(since.getUTCHours() - 3);
  const runs = await db.workflowRun.findMany({ where: { workflow: { key: jobKey }, startedAt: { gte: since } }, orderBy: { startedAt: "asc" }, select: { startedAt: true, metrics: true } });
  for (const r of runs) {
    const m = r.metrics as Record<string, unknown> | null;
    const v = m ? m[key] : undefined;
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const p = out.find((x) => x.day === ammanKey(r.startedAt));
    if (p) p.value = v;
  }
  return out;
}

/** The newest value of one metric of one job (any day), with when it was said. */
export async function latestMetric(jobKey: string, key: string): Promise<{ value: number; at: string } | null> {
  if (isDemo(process.env)) return null;
  const runs = await db.workflowRun.findMany({ where: { workflow: { key: jobKey } }, orderBy: { startedAt: "desc" }, take: 20, select: { startedAt: true, metrics: true } });
  for (const r of runs) {
    const v = (r.metrics as Record<string, unknown> | null)?.[key];
    if (typeof v === "number" && Number.isFinite(v)) return { value: v, at: r.startedAt.toISOString() };
  }
  return null;
}

export async function loadOpsRules(): Promise<OpsRules> {
  return readOpsRules(await getSetting("ops.rules"));
}

export interface TeamRow {
  key: string;
  name: string;
  claims: number | null;
  confirmed: number | null;
  rejected: number | null;
  noAnswer: number | null;
  /** step 10-C: confirmed ÷ pulled over the same days; null when nothing was pulled */
  confirmRate: number | null;
  noAnswerRate: number | null;
  firstClaimSec: number | null;
  stuck48h: number | null;
  reactivated: number | null;
  daysOfData: number;
  flag: PersonFlag | null;
}

export interface TeamData {
  days: number;
  rows: TeamRow[];
  /** the rejection reasons summed over the window, most frequent first */
  reasons: { reason: string; count: number }[];
  /** the team's totals (for someone who may not see names) */
  total: { claims: number | null; confirmed: number | null; rejected: number | null; noAnswer: number | null; stuck48h: number | null; confirmRate: number | null };
  medianNoAnswer: number | null;
  /** when the newest row of the window was filled (the numbers push); null when the window has no row */
  filledAt: string | null;
}

const sum = (xs: (number | null)[]): number | null => (xs.every((x) => x === null) ? null : xs.reduce<number>((s, x) => s + (x ?? 0), 0));

/**
 * The confirmation team over a range of days (`from`..`to`, Amman dates, both ends in; at most `MAX_PERIOD_DAYS`): a row per person (summed), the flag by the owner's limits, the reasons for rejection. ONE read of the stored rows,
 * by date, with only the columns that are summed (never a customer's data: the rows hold counts). Without `people: true` (the caller lacks `ops.people`, or did not say) no row is returned — the team's totals only, decided HERE on the
 * server, never hidden by the screen. The home card (step 10-C) will read this same loader, so the two cannot show different numbers.
 */
export async function loadTeam(range: { from: string; to: string }, opts: { people?: boolean } = {}): Promise<TeamData> {
  const people = opts.people === true;
  const from = range.from <= range.to ? range.from : range.to;
  const to = range.from <= range.to ? range.to : range.from;
  const wanted = daysBetween(from, to) + 1;
  const days = Math.min(wanted, MAX_PERIOD_DAYS);
  const first = wanted > days ? addDays(to, -(days - 1)) : from;
  const empty: TeamData = { days, rows: [], reasons: [], total: { claims: null, confirmed: null, rejected: null, noAnswer: null, stuck48h: null, confirmRate: null }, medianNoAnswer: null, filledAt: null };
  if (isDemo(process.env)) return empty;
  const [rows, rules, names] = await Promise.all([
    db.personDay.findMany({
      where: { date: { gte: new Date(`${first}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } },
      orderBy: { date: "asc" },
      select: { actorKey: true, updatedAt: true, claims: true, confirmed: true, rejected: true, noAnswer: true, firstClaimSec: true, stuck48h: true, reactivated: true, rejectReasons: true },
    }),
    loadOpsRules(),
    people ? directoryNames() : Promise.resolve({} as Record<string, string>),
  ]);
  const by = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = by.get(r.actorKey);
    if (list) list.push(r);
    else by.set(r.actorKey, [r]);
  }
  const reasonSum = new Map<string, number>();
  const team: Omit<TeamRow, "flag">[] = [...by.entries()].map(([key, list]) => {
    for (const r of list) for (const x of (Array.isArray(r.rejectReasons) ? r.rejectReasons : []) as { reason?: string; count?: number }[]) if (x?.reason) reasonSum.set(x.reason, (reasonSum.get(x.reason) ?? 0) + (Number(x.count) || 0));
    const claims = sum(list.map((r) => r.claims));
    const noAnswer = sum(list.map((r) => r.noAnswer));
    const fcs = list.map((r) => r.firstClaimSec).filter((x): x is number => x !== null);
    return {
      key,
      name: names[key] ?? key,
      claims,
      confirmed: sum(list.map((r) => r.confirmed)),
      rejected: sum(list.map((r) => r.rejected)),
      confirmRate: teamRate({ confirmed: sum(list.map((r) => r.confirmed)), claims }),
      noAnswer,
      noAnswerRate: noAnswerRate({ claims, noAnswer }),
      firstClaimSec: fcs.length ? Math.round(fcs.reduce((s, x) => s + x, 0) / fcs.length) : null,
      stuck48h: list.length ? list[list.length - 1]!.stuck48h : null,
      reactivated: sum(list.map((r) => r.reactivated)),
      daysOfData: list.length,
    };
  });
  const med = median(team.map((t) => t.noAnswerRate).filter((x): x is number => x !== null));
  return {
    days,
    rows: !people ? [] : team.map((t) => ({ ...t, flag: personFlag({ claims: t.claims, noAnswer: t.noAnswer, stuck48h: t.stuck48h, daysOfData: t.daysOfData }, med, rules) })).sort((a, b) => a.name.localeCompare(b.name)),
    reasons: [...reasonSum.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    total: { claims: sum(team.map((t) => t.claims)), confirmed: sum(team.map((t) => t.confirmed)), rejected: sum(team.map((t) => t.rejected)), noAnswer: sum(team.map((t) => t.noAnswer)), stuck48h: sum(team.map((t) => t.stuck48h)), confirmRate: teamRate({ confirmed: sum(team.map((t) => t.confirmed)), claims: sum(team.map((t) => t.claims)) }) },
    medianNoAnswer: med,
    filledAt: rows.length ? new Date(rows.reduce((m, r) => Math.max(m, r.updatedAt.getTime()), 0)).toISOString() : await lastFilledBefore(to),
  };
}

/**
 * When the window has no rows yet but reaches today, the age of the numbers is the newest row there is (the fill task may have stopped yesterday: «اليوم» is empty then and must still say so). A closed window claims no age. One bounded read of one column.
 */
async function lastFilledBefore(to: string): Promise<string | null> {
  if (to < ammanKey(new Date())) return null;
  const last = await db.personDay.findFirst({ orderBy: [{ date: "desc" }, { updatedAt: "desc" }], select: { updatedAt: true } }); // by the indexed date first: the last day that was filled
  return last ? last.updatedAt.toISOString() : null;
}

/** The last stock alert that was sent (a `Notification` whose key starts with `stock:`), for the stock page. */
export async function lastStockAlert(): Promise<{ title: string; at: string } | null> {
  if (isDemo(process.env)) return null;
  const n = await db.notification.findFirst({ where: { key: { startsWith: "stock:" } }, orderBy: { createdAt: "desc" }, select: { title: true, createdAt: true } });
  return n ? { title: n.title, at: n.createdAt.toISOString() } : null;
}

/**
 * The team for the home card: the same loader, kept for 30 seconds per window (the home redraws by itself and must not read the team's rows each time). Keys: `team:<from>:<to>:<names 0|1>` — one per window a person picks, never per person.
 * The tab reads fresh (`loadTeam`); a push (`upsertPersonDay`) and a save of the limits forget these keys, so a new number shows at once. Only the four presets are kept (`loadTeamCard`): a typed range is read fresh.
 */
export function loadTeamKept(range: { from: string; to: string }, opts: { people?: boolean } = {}): Promise<TeamData> {
  return memo(`team:${range.from}:${range.to}:${opts.people === true ? 1 : 0}`, 30_000, () => loadTeam(range, opts));
}

/** One row for the whole team, for a role that may not see names. */
export const wholeTeam = (t: TeamData): TeamRow[] =>
  t.total.claims === null && t.total.confirmed === null ? [] : [{ key: "all", name: "كل الفريق", claims: t.total.claims, confirmed: t.total.confirmed, rejected: t.total.rejected, confirmRate: t.total.confirmRate, noAnswer: t.total.noAnswer, noAnswerRate: noAnswerRate({ claims: t.total.claims, noAnswer: t.total.noAnswer }), firstClaimSec: null, stuck48h: t.total.stuck48h, reactivated: null, daysOfData: 0, flag: null }];
