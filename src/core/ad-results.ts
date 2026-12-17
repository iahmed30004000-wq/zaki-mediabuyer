/**
 * THE RESULT OF A VIDEO AND OF A GROUP on the ads page (D355, the owner's design 17/12) — pure. The limits are the owner's, in the settings (`ads.results`), and these are only his starting numbers: a cost per real order UNDER `successBelow` is a
 * success, between it and `failAbove` it is even, over `failAbove` it fails; a video whose share of its ad set's spend is under `unfairShareBelowPct` percent was «مظلوم» (it never got the spend to be judged). Nothing here knows a product or a country:
 * the same limits judge every line until the owner changes them. A cost that is not known is no result («—»), never a guess.
 */
export interface ResultRules {
  /** under this ($ per real order) = success · null = not set: nothing is judged by cost */
  successBelow: number | null;
  /** over this ($ per real order) = fail; between the two = even · null = not set */
  failAbove: number | null;
  /** a video that took less than this share (%) of its ad set's spend is «مظلوم» · null = not set */
  unfairShareBelowPct: number | null;
  /** the «last days» window of the second result, in days · null = not set */
  recentDays: number | null;
  /** a video that spent AT LEAST this ($) and sold nothing is a fail (its cost per order is already over the limit) · null = the fail limit itself */
  failNoOrderSpend: number | null;
}

/**
 * NO NUMBER OF THE OWNER'S IS WRITTEN HERE (D372, his rule: «ولا رقم حكم بالكود أبداً»). His starting numbers are the starting value of the setting `ads.results` (src/server/settings.ts › DEFAULT_SETTINGS), i.e. in the rule itself, and he changes them on the rules page.
 * A part that is missing or does not hold is `null` = «not set»: that part judges nothing (the screen says «—»), it is never replaced by a number from the code. The ratchet (`judgementLimits`) fails when a limit like these is written as a number in code.
 */
const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);

/** the saved rules, read safely; the success limit may not be over the fail limit (then both are «not set»: a contradiction judges nothing) */
export function parseResultRules(raw: unknown): ResultRules {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const days = num(r.recentDays, 1, 30);
  const out: ResultRules = {
    successBelow: num(r.successBelow, 0, 1000),
    failAbove: num(r.failAbove, 0, 1000),
    unfairShareBelowPct: num(r.unfairShareBelowPct, 0, 100),
    recentDays: days === null ? null : Math.round(days),
    failNoOrderSpend: num(r.failNoOrderSpend, 0, 100_000),
  };
  if (out.successBelow !== null && out.failAbove !== null && out.successBelow > out.failAbove) return { ...out, successBelow: null, failAbove: null };
  return out;
}

export type Result = "success" | "even" | "fail";
export const RESULT_AR: Record<Result, string> = { success: "ناجح", even: "متعادل", fail: "فاشل" };

/** the result of a cost per real order; null when the cost or a limit is not known */
export function resultOf(cost: number | null | undefined, rules: ResultRules): Result | null {
  if (cost === null || cost === undefined || !Number.isFinite(cost) || rules.successBelow === null || rules.failAbove === null) return null;
  return cost < rules.successBelow ? "success" : cost <= rules.failAbove ? "even" : "fail";
}

/** the cost of a video that SOLD NOTHING: once it spent the owner's «least spend before fail» (his own number, or the fail limit when he set none) the cost of an order is already over the limit = fail; before that nothing is judged */
export function noSaleResultOf(spend: number | null | undefined, orders: number | null | undefined, rules: ResultRules): Result | null {
  const least = rules.failNoOrderSpend ?? rules.failAbove;
  if (orders !== 0 || spend === null || spend === undefined || !Number.isFinite(spend) || !(spend > 0) || least === null) return null;
  return spend >= least ? "fail" : null;
}

/** «مظلوم»: the video's spend was a small share of its ad set's (so it was never given the chance to be judged); null when either spend is not known, the ad set spent nothing or the limit is not set */
export function isUnfair(videoSpend: number | null | undefined, groupSpend: number | null | undefined, rules: ResultRules): boolean | null {
  if (rules.unfairShareBelowPct === null || videoSpend === null || videoSpend === undefined || groupSpend === null || groupSpend === undefined || !(groupSpend > 0)) return null;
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
