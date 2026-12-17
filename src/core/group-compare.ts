/**
 * «قارن» (D364, the owner's order 17/12) — pure. Two or three ad groups side by side: the same numbers the cards show, one row per number, and which group is better in each (when two or more of them have the number). Nothing is written, nothing is
 * computed beyond picking the best: a number a group does not have stays «—» and never wins by default.
 */
import type { GroupView } from "./ad-groups";

export const MAX_COMPARE = 3;
export const MIN_COMPARE = 2;

export interface CompareRow {
  key: string;
  label: string;
  unit: "$" | "";
  /** the glossary term of the number (the «ليش؟») */
  term: "spend" | "orders" | "costPerOrder" | "confirmedOrdersDay" | null;
  values: (number | null)[];
  /** the index of the better group in this row, or null (a tie, a row nobody can be judged on, or fewer than two numbers) */
  best: number | null;
}

type Pick = (g: GroupView) => number | null;
interface Def {
  key: string;
  label: string;
  unit: "$" | "";
  term: CompareRow["term"];
  pick: Pick;
  /** lower is better (a cost), higher is better (orders), or no judgement (a budget is a choice, not a result) */
  better: "low" | "high" | null;
}

const DEFS: readonly Def[] = [
  { key: "costPerOrder", label: "تكلفة الطلب", unit: "$", term: "costPerOrder", pick: (g) => g.costPerOrder, better: "low" },
  { key: "orders", label: "الطلبات المؤكدة", unit: "", term: "orders", pick: (g) => g.orders, better: "high" },
  { key: "profit", label: "الربح / الخسارة", unit: "$", term: null, pick: (g) => g.profit, better: "high" },
  { key: "spend", label: "الصرف", unit: "$", term: "spend", pick: (g) => g.spend, better: null },
  { key: "budget", label: "الميزانية اليومية", unit: "$", term: "spend", pick: (g) => g.budget, better: null },
  { key: "confirmed", label: "مؤكد (نظام الطلبات)", unit: "", term: "confirmedOrdersDay", pick: (g) => g.confirmed, better: "high" },
  { key: "delivered", label: "مسلّم", unit: "", term: null, pick: (g) => g.delivered, better: "high" },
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
