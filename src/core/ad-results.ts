/**
 * THE RESULT OF A VIDEO AND OF A GROUP on the ads page (D355, the owner's design 17/12) — pure. The limits are the owner's, in the settings (`ads.results`), and these are only his starting numbers: a cost per real order UNDER `successBelow` is a
 * success, between it and `failAbove` it is even, over `failAbove` it fails; a video whose share of its ad set's spend is under `unfairShareBelowPct` percent was «مظلوم» (it never got the spend to be judged). Nothing here knows a product or a country:
 * the same limits judge every line until the owner changes them. A cost that is not known is no result («—»), never a guess.
 */
export interface ResultRules {
  /** under this ($ per real order) = success */
  successBelow: number;
  /** over this ($ per real order) = fail; between the two = even */
  failAbove: number;
  /** a video that took less than this share (%) of its ad set's spend is «مظلوم» */
  unfairShareBelowPct: number;
  /** the «last days» window of the second result, in days */
  recentDays: number;
}

/** the owner's starting numbers (17/12): under 3$ · 3$–4$ · over 4$ · under 10% · the last 3 days */
export const DEFAULT_RESULT_RULES: Readonly<ResultRules> = Object.freeze({ successBelow: 3, failAbove: 4, unfairShareBelowPct: 10, recentDays: 3 });

const num = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback);

/** the saved rules, read safely: a part that does not hold is the owner's starting number; the success limit may not be over the fail limit (then both go back to the starting numbers) */
export function parseResultRules(raw: unknown): ResultRules {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: ResultRules = {
    successBelow: num(r.successBelow, 0, 1000, DEFAULT_RESULT_RULES.successBelow),
    failAbove: num(r.failAbove, 0, 1000, DEFAULT_RESULT_RULES.failAbove),
    unfairShareBelowPct: num(r.unfairShareBelowPct, 0, 100, DEFAULT_RESULT_RULES.unfairShareBelowPct),
    recentDays: Math.round(num(r.recentDays, 1, 30, DEFAULT_RESULT_RULES.recentDays)),
  };
  if (out.successBelow > out.failAbove) return { ...out, successBelow: DEFAULT_RESULT_RULES.successBelow, failAbove: DEFAULT_RESULT_RULES.failAbove };
  return out;
}

export type Result = "success" | "even" | "fail";
export const RESULT_AR: Record<Result, string> = { success: "ناجح", even: "متعادل", fail: "فاشل" };

/** the result of a cost per real order; null when the cost is not known */
export function resultOf(cost: number | null | undefined, rules: ResultRules): Result | null {
  if (cost === null || cost === undefined || !Number.isFinite(cost)) return null;
  return cost < rules.successBelow ? "success" : cost <= rules.failAbove ? "even" : "fail";
}

/** «مظلوم»: the video's spend was a small share of its ad set's (so it was never given the chance to be judged); null when either spend is not known or the ad set spent nothing */
export function isUnfair(videoSpend: number | null | undefined, groupSpend: number | null | undefined, rules: ResultRules): boolean | null {
  if (videoSpend === null || videoSpend === undefined || groupSpend === null || groupSpend === undefined || !(groupSpend > 0)) return null;
  return (videoSpend / groupSpend) * 100 < rules.unfairShareBelowPct;
}

/** a video's two results side by side: since it came, and the last days; the arrow says which way the cost went (a falling cost is up for the owner) */
export interface VideoResult {
  since: { cost: number | null; result: Result | null };
  recent: { cost: number | null; result: Result | null };
  /** «down» = the recent cost is under the lifetime cost (better) · «up» = over it · null = one of them is not known */
  trend: "down" | "up" | null;
  unfair: boolean | null;
}
export function videoResultOf(life: { cost: number | null; spend: number | null }, recent: { cost: number | null }, groupSpend: number | null, rules: ResultRules): VideoResult {
  const trend = life.cost === null || recent.cost === null || life.cost === recent.cost ? null : recent.cost < life.cost ? "down" : "up";
  return { since: { cost: life.cost, result: resultOf(life.cost, rules) }, recent: { cost: recent.cost, result: resultOf(recent.cost, rules) }, trend, unfair: isUnfair(life.spend, groupSpend, rules) };
}
