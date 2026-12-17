/**
 * B7 · the group rules (pure): every N days an ad group is judged on its REAL cost per order, and the answer is one of
 *   raise    — under the raise limit: the budget goes up by a percent;
 *   hold     — between the two limits: nothing changes;
 *   stop     — over the stop limit: the group stops and a new one takes its place (same product, same page, same budget, born Paused);
 *   revert   — a group that was raised and went over the revert limit goes back to the budget it had before the raise; N days later the bracket judges it again.
 * Every number is the owner's, editable per country and per season (`group.rules`); his starting values are `DEFAULT_GROUP` (every 3 days · under 3$ +25% · 3–4$ hold · over 4$ stop and replace · a raised group over 3$ goes back).
 * The rules are OFF everywhere until the owner switches a country on (`enabled`). A number that is not typed switches ITS part off (no limit = no such move), never a guess. This file decides and proposes; it writes nothing and touches nothing at Meta:
 * what carries a decision out is a change set the owner approves, the new group is created Paused, and none of it is here.
 */
import { z } from "zod";
import { inSeason, sinceStart, validMd } from "./bank-flow";

export interface GroupParams {
  /** the rules work for this layer at all */
  enabled: boolean;
  /** a group is judged every this many days (and after any change of its budget) */
  windowDays: number;
  /** real cost per order UNDER this: raise. null = never raise */
  raiseBelow: number | null;
  /** the raise, as a share of the budget (0.25 = +25%). null = never raise */
  raiseBy: number | null;
  /** real cost per order OVER this: stop and replace. null = never stop */
  stopAbove: number | null;
  /** a raised group whose cost is OVER this goes back to its budget before the raise. null = never goes back */
  revertAbove: number | null;
}

/** The owner's own starting numbers (his word 16/12: «كلو قابل للتعديل لكن هذا الديفولت»). Switched off: a country is turned on by him. */
export const DEFAULT_GROUP: GroupParams = { enabled: false, windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 };

export type GroupScalars = Partial<GroupParams>;

/**
 * The owner's starting numbers PER COUNTRY (his word 16/12, relayed 17/12): Syria = the base ladder written out (every 3 days · under 3$ +25% · 3–4$ hold · over 4$ stop and replace · a raised group over 3$ goes back); Jordan = no raising, stop what is over 3$ on its last 2 days.
 * They are only where the editor begins: a saved country row lays over them value by value (an explicit null switches that part off), and nothing here switches a country on — `enabled` stays the base's (off).
 */
export const DEFAULT_COUNTRY_GROUP: Readonly<Record<string, GroupScalars>> = {
  SY: { windowDays: 3, raiseBelow: 3, raiseBy: 0.25, stopAbove: 4, revertAbove: 3 },
  JO: { windowDays: 2, raiseBelow: null, raiseBy: null, stopAbove: 3, revertAbove: null },
};

/** the saved country rows over the starting ones: a country the owner never wrote has the starting row; one he wrote keeps his values and takes the starting ones for what he left out */
function withCountryDefaults(saved: Record<string, GroupScalars>): Record<string, GroupScalars> {
  const out: Record<string, GroupScalars> = Object.fromEntries(Object.entries(DEFAULT_COUNTRY_GROUP).map(([c, v]) => [c, { ...v }]));
  for (const [c, v] of Object.entries(saved)) out[c] = { ...out[c], ...v };
  return out;
}

export interface GroupSeason extends GroupScalars {
  name: string;
  from: string;
  to: string;
  countries?: Record<string, GroupScalars>;
}
export interface GroupRules {
  base: GroupParams;
  countries: Record<string, GroupScalars>;
  seasons: GroupSeason[];
}

const MAX_DAYS = 30;
const MAX_COST = 100_000;
const MAX_RAISE = 5;
const MAX_COUNTRIES = 50;
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const isCost = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_COST;
const isRaise = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= MAX_RAISE;
const isDays = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= MAX_DAYS;

/** a layer's numbers from a saved object: one that does not hold is LEFT OUT (never turned into «not typed»); only an explicit null is a null */
function scalarsOf(raw: unknown): GroupScalars {
  const out: GroupScalars = {};
  if (!isPlain(raw)) return out;
  if (typeof raw.enabled === "boolean") out.enabled = raw.enabled;
  if (isDays(raw.windowDays)) out.windowDays = raw.windowDays;
  if (raw.raiseBelow === null || isCost(raw.raiseBelow)) out.raiseBelow = raw.raiseBelow;
  if (raw.raiseBy === null || isRaise(raw.raiseBy)) out.raiseBy = raw.raiseBy;
  if (raw.stopAbove === null || isCost(raw.stopAbove)) out.stopAbove = raw.stopAbove;
  if (raw.revertAbove === null || isCost(raw.revertAbove)) out.revertAbove = raw.revertAbove;
  return out;
}

function countriesOf(raw: unknown): Record<string, GroupScalars> {
  const out: Record<string, GroupScalars> = {};
  if (!isPlain(raw)) return out;
  for (const [country, v] of Object.entries(raw).slice(0, MAX_COUNTRIES)) {
    const c = country.toUpperCase();
    if (!/^[A-Za-z]{2}$/.test(country) || Object.hasOwn(out, c)) continue;
    out[c] = scalarsOf(v);
  }
  return out;
}

/** The saved rules, read safely: whatever does not hold is left out and the owner's starting number stands. */
export function parseGroupRules(raw: unknown): GroupRules {
  if (!isPlain(raw)) return { base: DEFAULT_GROUP, countries: withCountryDefaults({}), seasons: [] };
  const base: GroupParams = { ...DEFAULT_GROUP, ...scalarsOf(raw) };
  const seasons: GroupSeason[] = [];
  if (Array.isArray(raw.seasons)) {
    for (const s of raw.seasons.slice(0, 24)) {
      if (!isPlain(s) || typeof s.name !== "string" || !s.name.trim() || s.name.length > 60 || typeof s.from !== "string" || typeof s.to !== "string" || !validMd(s.from) || !validMd(s.to)) continue;
      seasons.push({ name: s.name.trim(), from: s.from, to: s.to, ...scalarsOf(s), ...(s.countries !== undefined ? { countries: countriesOf(s.countries) } : {}) });
    }
  }
  return { base, countries: withCountryDefaults(countriesOf(raw.countries)), seasons };
}

/** The numbers in force on a day (YYYY-MM-DD) for a country: the base, the base's own for that country, then each active season (the one that started latest last), each with its own for that country over it. */
export function groupAt(rules: GroupRules, day: string, country?: string | null): GroupParams {
  const md = /^\d{4}-(\d{2}-\d{2})$/.exec(day)?.[1];
  const c = country?.toUpperCase();
  const own = (m: Record<string, GroupScalars> | undefined): GroupScalars => (c && m && Object.hasOwn(m, c) ? m[c]! : {});
  let out: GroupParams = { ...rules.base, ...own(rules.countries) };
  if (!md || !validMd(md)) return out;
  const active = rules.seasons.filter((s) => inSeason(s, md)).sort((a, b) => sinceStart(b, md) - sinceStart(a, md));
  for (const s of active) {
    const { name: _n, from: _f, to: _t, countries, ...sc } = s;
    out = { ...out, ...sc, ...own(countries) };
  }
  return out;
}

// ───────── the door's strict check ─────────

const cost = z.number().min(0.01, "التكلفة 0.01 على الأقل").max(MAX_COST, "الرقم كبير كتير");
const scalarsZ = {
  enabled: z.boolean().optional(),
  windowDays: z.number().int("اكتب عدد صحيح").min(1, "يوم على الأقل").max(MAX_DAYS, `${MAX_DAYS} يوم بالكتير`).optional(),
  raiseBelow: cost.nullable().optional(),
  raiseBy: z.number().min(0.0001, "نسبة الزيادة أكبر من صفر").max(MAX_RAISE, "نسبة الزيادة كبيرة كتير").nullable().optional(),
  stopAbove: cost.nullable().optional(),
  revertAbove: cost.nullable().optional(),
};
const ordered = (o: { raiseBelow?: number | null; stopAbove?: number | null }) => o.raiseBelow == null || o.stopAbove == null || o.raiseBelow <= o.stopAbove;
const ORDERED = "حد الزيادة لازم يكون أقل من حد التوقيف أو يساويه";
const layerZ = z.strictObject(scalarsZ).refine(ordered, ORDERED);
const country = z.string().regex(/^[A-Za-z]{2}$/, "رمز البلد حرفين مثل SY");
const md = z.string().refine(validMd, "اليوم لازم يكون شهر-يوم مثل 11-15");
const uniqueUpper = (keys: string[]) => new Set(keys.map((k) => k.toUpperCase())).size === keys.length;
const countriesZ = z.record(country, layerZ).refine((o) => Object.keys(o).length <= MAX_COUNTRIES && uniqueUpper(Object.keys(o)), "بلد مكرر أو كتير بلدان");
// the saved row lays over the starting one (SY · JO): the order of the limits is judged on the MERGED numbers, or a row that only moves one limit could leave the pair out of order
const orderedMerged = (o: Record<string, GroupScalars>) => Object.entries(o).every(([c, v]) => ordered({ ...DEFAULT_COUNTRY_GROUP[c.toUpperCase()], ...v }));
const countriesOrderedZ = countriesZ.refine(orderedMerged, "حد الزيادة لازم يكون أقل من حد التوقيف أو يساويه (مع رقم البلد الافتراضي)");

/** `group.rules` as the door takes it (null = back to the owner's starting numbers, switched off). A key the reader does not know is refused, not ignored. */
export const groupDocSchema = z
  .strictObject({
    ...scalarsZ,
    countries: countriesOrderedZ.optional(),
    seasons: z.array(z.strictObject({ name: z.string().trim().min(1, "للموسم اسم").max(60, "اسم الموسم طويل"), from: md, to: md, ...scalarsZ, countries: countriesZ.optional() }).refine(ordered, ORDERED)).max(24, "24 موسم بالكتير").optional(),
  })
  .nullable()
  .refine((d) => d === null || ordered(d), ORDERED);

// ───────── the decision ─────────

export interface GroupFacts {
  /** the group's cost per REAL order over its window (USD); null = cannot be told */
  costPerOrder: number | null;
  /** real orders and spend over the same window (USD) */
  orders: number;
  spendUsd: number | null;
  /** the group's daily budget now (the unit the account uses); null = unknown */
  budget: number | null;
  /** the budget it had before the last raise, while it is still raised; null = not raised */
  preRaiseBudget: number | null;
  /** days since its budget or status last changed (or since it was made); null = unknown */
  daysSinceChange: number | null;
}

export type GroupDecision =
  | { action: "wait"; why: string }
  | { action: "hold"; why: string }
  | { action: "raise"; why: string; from: number; to: number }
  | { action: "revert"; why: string; from: number; to: number }
  | { action: "stop_replace"; why: string; replacement: { budget: number; sameProduct: true; samePage: true; startsPaused: true } };

const round2 = (n: number): number => Math.round(n * 100) / 100;
const usd = (n: number): string => `$${n.toFixed(2)}`;

/**
 * One group, one answer, from its facts and the numbers in force. The order of the questions is the owner's: first «is it time», then «did a raised group go bad» (back to the old budget, whatever the bracket says), then the bracket (stop · raise · hold).
 * Money that cannot be told is never guessed: a missing cost, budget or day count waits. No order at all counts as an infinite cost only once the group has spent more than the stop limit (one order's worth), never before.
 */
export function decideGroup(f: GroupFacts, p: GroupParams): GroupDecision {
  if (!p.enabled) return { action: "wait", why: "قواعد المجموعات مطفية" };
  if (f.daysSinceChange === null) return { action: "wait", why: "ما انعرف من كم يوم تغيّرت" };
  if (f.daysSinceChange < p.windowDays) return { action: "wait", why: `لسا ما مرّ ${p.windowDays} أيام` };
  // the numbers in force must be in order after the layers are merged; if not, nothing is decided
  if (p.raiseBelow !== null && p.stopAbove !== null && p.raiseBelow > p.stopAbove) return { action: "wait", why: "حد الزيادة أكبر من حد التوقيف: رتّب الأرقام" };
  let c: number | null = f.costPerOrder;
  if (c === null && f.orders === 0 && f.spendUsd !== null && p.stopAbove !== null && f.spendUsd > p.stopAbove) c = Infinity;
  // a cost has to be a real one and agree with the orders it comes from: otherwise it is not known
  else if (c !== null && (!Number.isFinite(c) || c <= 0 || !(f.orders > 0))) c = null;
  if (c === null) return { action: "wait", why: "ما انعرفت تكلفة الطلب الحقيقي" };
  const shown = Number.isFinite(c) ? `تكلفة الطلب ${usd(c)}` : "صرفت وما جاها ولا طلب حقيقي";
  const budget = f.budget !== null && Number.isFinite(f.budget) && f.budget > 0 ? f.budget : null;
  // «raised» only while the budget before the raise is a real, lower figure
  const back = f.preRaiseBudget !== null && Number.isFinite(f.preRaiseBudget) && f.preRaiseBudget > 0 && budget !== null && f.preRaiseBudget < budget ? f.preRaiseBudget : null;

  if (f.preRaiseBudget !== null && budget === null && p.revertAbove !== null && c > p.revertAbove) return { action: "wait", why: "ما انعرفت الميزانية" };
  if (back !== null && p.revertAbove !== null && c > p.revertAbove) {
    return { action: "revert", why: `${shown}، فوق ${usd(p.revertAbove)} بعد الزيادة: ترجع لميزانيتها قبل الزيادة`, from: budget!, to: back };
  }
  if (p.stopAbove !== null && c > p.stopAbove) {
    if (budget === null) return { action: "wait", why: "ما انعرفت الميزانية" };
    return { action: "stop_replace", why: `${shown}، فوق ${usd(p.stopAbove)}: بتوقف وبتنعمل مجموعة جديدة مكانها`, replacement: { budget, sameProduct: true, samePage: true, startsPaused: true } };
  }
  if (p.raiseBelow !== null && p.raiseBy !== null && c < p.raiseBelow) {
    if (budget === null) return { action: "wait", why: "ما انعرفت الميزانية" };
    return { action: "raise", why: `${shown}، تحت ${usd(p.raiseBelow)}: زيادة ${Math.round(p.raiseBy * 10000) / 100}%`, from: budget, to: round2(budget * (1 + p.raiseBy)) };
  }
  return { action: "hold", why: `${shown}: بين الحدّين، ما بيتغيّر شي` };
}
