/**
 * STEP 14 · RULES PER COUNTRY, AND THE NUMBER WE JUDGE BY — pure.
 *
 * A country's rules are the base rule set (`campaign.rules`) with the owner's overrides for that country laid over it (`rules.countries`). No override = the base
 * = exactly today's rules. Which number a country is judged by is the rule `numberBasis`:
 *   mixed      — today's behaviour: the order system's number where it names the ad, else Meta's number × the ratio (the default, and what every country starts on);
 *   oms        — the order system's truth only (the written rule «القرار على حقيقة الـ OMS»); where it names no ad, nothing is judged;
 *   meta       — Meta's number as it is;
 *   meta_ratio — Meta's number × the country's ratio (`realCostFactor`).
 * The last two are an exception the owner chose with his own word: the screen and every decision it produces say so.
 */
import { applyOverride, COUNTRY_KEYS, type CampaignRules } from "./rules-v2";

export type NumberBasis = CampaignRules["numberBasis"];

export const BASIS_AR: Record<NumberBasis, string> = {
  mixed: "متل اليوم (الـOMS لما بيسمّي الإعلان، وإلا ميتا × النسبة)",
  oms: "حقيقة الـOMS بس",
  meta: "رقم ميتا",
  meta_ratio: "رقم ميتا × نسبة",
};

/** An exception to the written rule (the OMS is the truth): what the owner chose by his own word. */
export const isException = (b: NumberBasis): boolean => b === "meta" || b === "meta_ratio";

export const exceptionNote = (r: Pick<CampaignRules, "numberBasis">): string => (isException(r.numberBasis) ? ` (استثناء بكلمتك: ${BASIS_AR[r.numberBasis]})` : "");

/** The saved overrides: a country code → the part of the rules it changes. Anything that is not a plain object under a two-letter code is dropped. */
export function parseCountryOverrides(raw: unknown): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[A-Z]{2}$/.test(k) && v && typeof v === "object" && !Array.isArray(v) && Object.keys(out).length < 20) out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([key]) => (COUNTRY_KEYS as readonly string[]).includes(key)));
  }
  return out;
}

/** The rules that judge one market. A market with no override (or none known) is judged by the base rules, unchanged. */
export function rulesForMarket(base: CampaignRules, overrides: Record<string, Record<string, unknown>>, market: string | null | undefined): CampaignRules {
  const over = market ? overrides[market] : undefined;
  return over ? applyOverride(base, over) : base;
}
