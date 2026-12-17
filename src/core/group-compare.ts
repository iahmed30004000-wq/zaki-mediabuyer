/**
 * «قارن» (D364, the owner's order 17/12) — pure. Two or three ad groups side by side: the same numbers the cards show, one row per number, and which group is better in each (when two or more of them have the number). Nothing is written, nothing is
 * computed beyond picking the best: a number a group does not have stays «—» and never wins by default.
 */
import type { GroupView } from "./ad-groups";
import type { SeriesDay } from "./ads-series";
import type { TermKey } from "@/lib/glossary";

export const MAX_COMPARE = 3;
export const MIN_COMPARE = 2;

export interface CompareRow {
  key: string;
  label: string;
  unit: "$" | "";
  /** the glossary term of the number (the «ليش؟») */
  term: TermKey | null;
  values: (number | null)[];
  /** the index of the better group in this row, or null (a tie, a row nobody can be judged on, or fewer than two numbers) */
  best: number | null;
}

type Pick = (g: GroupView) => number | null;
interface Def {
  key: string;
  label: string;
  unit: "$" | "";
  term: TermKey | null;
  pick: Pick;
  /** lower is better (a cost), higher is better (orders), or no judgement (a budget is a choice, not a result) */
  better: "low" | "high" | null;
}

const DEFS: readonly Def[] = [
  { key: "costPerOrder", label: "تكلفة الطلب", unit: "$", term: "costPerOrder", pick: (g) => g.costPerOrder, better: "low" },
  { key: "orders", label: "الطلبات", unit: "", term: "orders", pick: (g) => g.orders, better: "high" },
  { key: "profit", label: "الربح / الخسارة", unit: "$", term: null, pick: (g) => g.profit, better: "high" },
  { key: "spend", label: "الصرف", unit: "$", term: "spend", pick: (g) => g.spend, better: null },
  { key: "budget", label: "الميزانية اليومية", unit: "$", term: "budgetDaily", pick: (g) => g.budget, better: null },
  { key: "confirmed", label: "مؤكد (نظام الطلبات)", unit: "", term: null, pick: (g) => g.confirmed, better: "high" },
  { key: "delivered", label: "مسلّم", unit: "", term: "deliveredN", pick: (g) => g.delivered, better: "high" },
  { key: "clicks", label: "نقرات", unit: "", term: null, pick: (g) => g.clicks, better: null },
  { key: "impressions", label: "ظهور", unit: "", term: null, pick: (g) => g.impressions, better: null },
  { key: "videos", label: "عدد الفيديوهات", unit: "", term: null, pick: (g) => g.videos.length, better: null },
];

/** The rows of the comparison. A group with no number in a row shows «—» there; the best is judged only among those that have it, and a tie has no best. */
export function compareGroups(groups: readonly GroupView[]): CompareRow[] {
  const g = groups.slice(0, MAX_COMPARE);
  return DEFS.map((d) => {
    const values = g.map((x) => {
      const v = d.pick(x);
      return v !== null && Number.isFinite(v) ? v : null;
    });
    const known = values.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
    let best: number | null = null;
    if (d.better && known.length >= 2) {
      const top = d.better === "low" ? Math.min(...known.map((k) => k.v)) : Math.max(...known.map((k) => k.v));
      const winners = known.filter((k) => k.v === top);
      // a cost of nothing (zero orders' division) is no win: the judgement needs a real figure
      if (winners.length === 1 && !(d.better === "low" && top <= 0)) best = winners[0]!.i;
    }
    return { key: d.key, label: d.label, unit: d.unit, term: d.term, values, best };
  });
}

/** the ids kept after one press on a group's «قارن»: it joins (up to the most), or leaves; a press past the most changes nothing and says so */
export function toggleCompare(picked: readonly string[], id: string): { picked: string[]; full: boolean } {
  if (picked.includes(id)) return { picked: picked.filter((x) => x !== id), full: false };
  if (picked.length >= MAX_COMPARE) return { picked: [...picked], full: true };
  return { picked: [...picked, id], full: false };
}

// ───────────── «ارسمهم»: the groups' days on one chart ─────────────


export type ChartMetric = "spend" | "purchases";
export const CHART_METRICS: readonly { key: ChartMetric; label: string; unit: "$" | "" }[] = [
  { key: "spend", label: "الصرف باليوم", unit: "$" },
  { key: "purchases", label: "شراء البكسل باليوم", unit: "" },
];

export interface CompareChart {
  /** the days, oldest first (the union of the groups' days) */
  days: string[];
  /** one line per group, a day with no number is null (a gap, never a zero) */
  lines: (number | null)[][];
  /** one scale for every line: from zero to the biggest number of any of them; null when nobody has a number */
  domain: [number, number] | null;
  /** every number is zero: the scale is only drawn (0..1), it is not a figure to read */
  allZero: boolean;
  /** what each line adds up to over the days (null when it has no number at all) */
  totals: (number | null)[];
}

/** The groups' series on one scale. A group whose series did not come (null) is a line with no numbers; the lines are aligned on the days (the dates, not the positions). */
export function chartOf(series: readonly (readonly SeriesDay[] | null)[], metric: ChartMetric): CompareChart {
  const days = [...new Set(series.flatMap((s) => (s ?? []).map((d) => d.day)))].sort();
  const lines = series.map((s) => {
    const by = new Map((s ?? []).map((d) => [d.day, d[metric]] as const));
    return days.map((day) => by.get(day) ?? null);
  });
  const all = lines.flat().filter((v): v is number => v !== null && Number.isFinite(v));
  const totals = lines.map((l) => (l.every((v) => v === null) ? null : Math.round(l.reduce<number>((t, v) => t + (v ?? 0), 0) * 100) / 100));
  const top = Math.max(...all, 0);
  return { days, lines, domain: all.length ? [0, top || 1] : null, allZero: all.length > 0 && top === 0, totals };
}
