/**
 * «طابق الأرقام» — the gatherer (D348). Reads the numbers the Numbers screen already computes for a period and market (so the two can never disagree), the card's fee and each market's rule set, and hands them to `compareLine`.
 * Reads only; nothing is written. The period is the same one the Numbers screen reads (`d` = today · yesterday · 7d, or a custom `from`–`to`).
 */
import { compareLine, type CompareLine } from "@/core/reconcile";
import { rulesForMarket } from "@/core/country-rules";
import { readRules } from "@/core/rules-v2";
import { rangeLabel } from "@/core/dates";
import { loadNumbers, type NumbersQuery } from "@/lib/numbers-view";
import { loadCountryOverrides } from "./country-rules";
import { getSetting } from "./settings";

export interface CompareData {
  demo: boolean;
  /** the period said in words, to be written above the table */
  label: string;
  from: string;
  to: string;
  market: string | null;
  fee: number;
  lines: CompareLine[];
  total: CompareLine | null;
  missingRates: string[];
  spendGapDays: string[];
  /** the clock of this read (a component never reads the clock while it draws) */
  nowMs: number;
}

export async function loadReconcile(q: NumbersQuery, now = new Date()): Promise<CompareData> {
  const [data, feeRaw, base, overrides] = await Promise.all([loadNumbers(q, now), getSetting("economics.fx_fee"), getSetting("campaign.rules"), loadCountryOverrides()]);
  const fee = Number.isFinite(Number(feeRaw)) ? Number(feeRaw) : 0;
  const rules = readRules(base);
  const gaps = data.spendGapDays ?? [];
  const lines = data.products.map((p) => {
    const r = rulesForMarket(rules, overrides, p.market ?? null);
    return compareLine({ key: p.key ?? p.code, name: p.name, market: p.market ?? null, set: p.current, fee, factor: r.realCostFactor, basis: r.numberBasis, spendGapDays: gaps, missingRates: data.missingRates });
  });
  const r = rulesForMarket(rules, overrides, data.market);
  const total = data.products.length ? compareLine({ key: "total", name: "المجموع", market: data.market, set: data.totals.current, fee, factor: r.realCostFactor, basis: r.numberBasis, spendGapDays: gaps, missingRates: data.missingRates }) : null;
  return { demo: data.demo, label: rangeLabel(data.range), from: data.range.from, to: data.range.to, market: data.market, fee, lines, total, missingRates: data.missingRates, spendGapDays: gaps, nowMs: now.getTime() };
}
