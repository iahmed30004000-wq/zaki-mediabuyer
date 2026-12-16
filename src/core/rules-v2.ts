/**
 * THE CAMPAIGN RULES v2 (v4 · F) — the owner's operating rules as DATA: editable in the settings, versioned like every
 * setting, read by Claude through `get_rules` so it always works on the latest version, and enforced in the alerts.
 * Pure: validation, the sentences, and the list of what is still missing.
 *
 * What is NOT here on purpose: any amount in dollars. The caps, the targets, the break-even of each product and the
 * thresholds for a single ad are the owner's numbers — he types them in the rules page (they are stored in the database,
 * never in this repository). Until he does, they are `null`, `get_rules` says which ones are missing, and the checks that
 * need them stay silent instead of guessing.
 */
import { z } from "zod";

const money = z.number().nonnegative().max(1_000_000).nullable();
const share = z.number().min(0).max(10).nullable();
const days = z.number().int().min(0).max(60);
const hours = z.number().int().min(0).max(720);
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const CampaignRulesSchema = z
  .object({
    nightRound: hm.describe("وقت جولة الليل — الوقت الوحيد اللي بيصير فيه تغيير"),
    maxPausesPerRound: z.number().int().min(0).max(1000).nullable().describe("أقصى عدد إيقافات بتعملها الجولة لحالها (الباقي بيصير طلب لإلك)"),
    numberBasis: z.enum(["mixed", "oms", "meta", "meta_ratio"]).describe("الرقم اللي بنحكم فيه: mixed = متل اليوم (الـOMS لما بيسمّي الإعلان وإلا البكسل×المعامل) · oms · meta · meta_ratio"),
    judgeDays: days,
    ignoreFirstDay: z.boolean(),
    realCostFactor: z.number().min(1).max(3).describe("تكلفة الطلب الحقيقي = تكلفة البكسل × هالعامل"),
    targetCost: money.describe("الهدف: تكلفة الطلب الحقيقي أقل من"),
    breakeven: z.record(z.string(), z.number().nonnegative().max(1000)).describe("نقطة التعادل لكل منتج (دولار للطلب الحقيقي)"),
    adsetPauseDays: days,
    ad: z
      .object({ minAdsetHours: hours, spendZeroSales: money, spendOneSale: money, daysAboveBreakeven: days, untestedShare: share })
      .strict(),
    newAdsetFreezeHours: hours,
    scale: z
      .object({ maxCost: money, days, stepPct: share, everyHours: hours, maxWeekPct: share, stockBlocks: z.boolean(), capRunning: money, proposeCapRaiseDays: days, minConfirmed: z.number().int().min(0).max(1000) })
      .strict(),
    revert: z.object({ backToOldBudget: z.boolean(), pauseAfterHours: hours }).strict(),
    stock: z.object({ redDays: days, orangeDays: days, yellowDays: days, audience: z.array(z.string().trim().min(1).max(30)).max(10) }).strict(),
    videos: z
      .object({
        fatigueFrequency: z.number().min(0).max(100),
        fatigueDropPct: share,
        fatigueCostDays: days,
        fatigueCostMax: money,
        winnerScenarios: z.number().int().min(0).max(50),
        bankMin: z.number().int().min(0).max(1000),
        batch: z.number().int().min(0).max(1000),
        batchRefs: z.number().int().min(0).max(1000),
        batchWinners: z.number().int().min(0).max(1000),
      })
      .strict(),
    budgets: z.object({ runningCap: money, newProductTests: money, testPerProduct: money, fallbackTotal: money }).strict(),
    newProductTest: z.object({ perDay: money, ignoreDay1: z.boolean(), day2Max: money, day3Max: money, maxSpend: money }).strict(),
    returns: z.object({ stopShare: z.number().min(0).max(1), windowShipments: z.number().int().min(0).max(100000), minShipments: z.number().int().min(0).max(100000) }).strict(),
  })
  .strict();
export type CampaignRules = z.infer<typeof CampaignRulesSchema>;

/** Process defaults only (days, hours, shares, switches). Every dollar amount starts empty. */
export const DEFAULT_RULES: CampaignRules = {
  nightRound: "00:35",
  maxPausesPerRound: null,
  numberBasis: "mixed",
  judgeDays: 3,
  ignoreFirstDay: true,
  realCostFactor: 1.16,
  targetCost: null,
  breakeven: {},
  adsetPauseDays: 3,
  ad: { minAdsetHours: 48, spendZeroSales: null, spendOneSale: null, daysAboveBreakeven: 3, untestedShare: 0.1 },
  newAdsetFreezeHours: 72,
  scale: { maxCost: null, days: 3, stepPct: 0.2, everyHours: 48, maxWeekPct: 0.5, stockBlocks: false, capRunning: null, proposeCapRaiseDays: 3, minConfirmed: 5 },
  revert: { backToOldBudget: true, pauseAfterHours: 48 },
  stock: { redDays: 7, orangeDays: 10, yellowDays: 14, audience: ["owner", "abdullah", "mohammad"] },
  videos: { fatigueFrequency: 3, fatigueDropPct: 0.25, fatigueCostDays: 3, fatigueCostMax: null, winnerScenarios: 2, bankMin: 10, batch: 50, batchRefs: 25, batchWinners: 25 },
  budgets: { runningCap: null, newProductTests: null, testPerProduct: null, fallbackTotal: null },
  newProductTest: { perDay: null, ignoreDay1: true, day2Max: null, day3Max: null, maxSpend: null },
  returns: { stopShare: 0.32, windowShipments: 50, minShipments: 10 },
};

/** Whatever is stored (maybe from an older version of the rules) over the defaults, then checked. Never throws: a broken value falls back to the defaults. */
export function readRules(stored: unknown): CampaignRules {
  const merged = merge(DEFAULT_RULES, stored);
  if (!["mixed", "oms", "meta", "meta_ratio"].includes(merged.numberBasis)) merged.numberBasis = "mixed";
  // the cap is the one nullable number whose default is null (merge takes any stored value): a bad one empties the cap alone, never resets every rule
  if (!(Number.isInteger(merged.maxPausesPerRound) && merged.maxPausesPerRound! >= 0 && merged.maxPausesPerRound! <= 1000)) merged.maxPausesPerRound = null;
  const ok = CampaignRulesSchema.safeParse(merged);
  return ok.success ? ok.data : DEFAULT_RULES;
}

/** step 14 · one country's own rules: its saved overrides over the base set. Anything unreadable leaves the base untouched (never a silent change of rule). */
/** What a country may change: only what the night judge reads per market. Anything else (the caps, the return stop, the ladder, a break-even map) is the base's, so it cannot be set where it would do nothing. */
export const COUNTRY_KEYS = ["numberBasis", "realCostFactor", "judgeDays", "ignoreFirstDay", "adsetPauseDays", "ad", "newAdsetFreezeHours", "revert"] as const;
const allowed = (over: unknown): over is Record<string, unknown> => !!over && typeof over === "object" && !Array.isArray(over) && Object.keys(over).every((k) => (COUNTRY_KEYS as readonly string[]).includes(k));

export function applyOverride(base: CampaignRules, over: unknown): CampaignRules {
  if (!allowed(over)) return base;
  const merged = merge(base, over);
  const ok = CampaignRulesSchema.safeParse(merged);
  return ok.success ? ok.data : base;
}

/** step 14 · true when the overrides, laid over the base, give a rule set the schema accepts (the door refuses a save that would not). */
export function overrideIsValid(base: CampaignRules, over: unknown): boolean {
  return cleanOverride(base, over) !== null;
}

/** The override as the rules will read it (the validated shape, never the raw body), or null when any key is not allowed, has another type than the base's, or leaves an invalid rule set. */
export function cleanOverride(base: CampaignRules, over: unknown): Record<string, unknown> | null {
  if (!allowed(over)) return null;
  const sameType = (a: unknown, b: unknown) => typeof a === typeof b && Array.isArray(a) === Array.isArray(b);
  if (!Object.keys(over).every((k) => sameType(over[k], (base as unknown as Record<string, unknown>)[k]))) return null;
  const ok = CampaignRulesSchema.safeParse(merge(base, over));
  if (!ok.success) return null;
  const data = ok.data as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.keys(over).map((k) => [k, data[k]]));
}

function merge<T>(base: T, over: unknown): T {
  if (over === null || over === undefined) return base;
  if (Array.isArray(base) || typeof base !== "object" || base === null) return (typeof over === typeof base || base === null ? over : base) as T;
  if (typeof over !== "object" || Array.isArray(over)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    // `breakeven` is a free map (product → amount): taken whole, not key by key from the defaults
    out[k] = k in out ? (k === "breakeven" ? (v && typeof v === "object" ? v : out[k]) : merge(out[k], v)) : v;
  }
  return out as T;
}

export { describeRules, missingRules } from "./rules-v2-text";

export { BREAKEVEN_ALL, breakevenOf, breakevenShownOf } from "./rules-v2-text";
