/**
 * LEGO · L8 — THE GOALS (docs/lego/SPEC.md, A.8): «نوصل 5000 لايك هالأسبوع». Pure: the bounds of a period, what has been reached, what is expected by now, what is needed per remaining day, whether we are ahead / on pace / behind,
 * the goal as a sentence, and the plan that answers «كيف نوصل؟». Every number that is not known is null («—»): never a zero, never a guess. The site reads the numbers; this file only does the arithmetic.
 */
import { addDays, ammanKey, daysBetween, ammanClock } from "./dates";
import { SET_KEYS } from "./numbers";
import { isMoneyKey } from "./redact-money";
import { GOAL_IF_BEHIND, GOAL_PERIODS } from "./goal-enums";

export { GOAL_IF_BEHIND, GOAL_PERIODS };
export type GoalPeriod = (typeof GOAL_PERIODS)[number];
export type GoalIfBehind = (typeof GOAL_IF_BEHIND)[number];
export type GoalState = "ahead" | "pace" | "behind" | "reached" | "unknown";

export const PERIOD_AR: Record<GoalPeriod, string> = { day: "يومي", week: "أسبوعي", month: "شهري" };
export const PERIOD_THIS: Record<GoalPeriod, string> = { day: "اليوم", week: "هالأسبوع", month: "هالشهر" };
export const IF_BEHIND_AR: Record<GoalIfBehind, string> = { notify: "نبّهني", plan: "اقترح خطة", task: "شغّل مهمة" };

/** What a number of the site counts as: a flow adds up across the days (orders, spend), a level is judged as it is (a rate, a cost, the stock). */
const FLOW_KEYS: ReadonlySet<string> = new Set([
  "spend", "pixelPurchases", "ordersIn", "uniqueCustomers", "duplicates", "confirmed", "rejected", "cancelled",
  "shippedOrders", "shippedPieces", "delivered", "returned", "expectedRevenue", "expectedShipping", "expectedProfit",
]);

export type CountKind = "flow" | "level";
/** A number of the site's own set is a flow or a level; a counter (pushed, one value a day) is always a flow. */
export const countKind = (counts: string): CountKind => ((SET_KEYS as readonly string[]).includes(counts) ? (FLOW_KEYS.has(counts) ? "flow" : "level") : "flow");
export const isSiteNumber = (counts: string): boolean => (SET_KEYS as readonly string[]).includes(counts);
/** A goal on money (profit, margin …) is seen only with `money.view`. */
export const isMoneyGoal = (counts: string): boolean => isSiteNumber(counts) && isMoneyKey(counts);
/** For a level, «more is better» unless it is a cost or a rate of bad things: those aim to stay AT or BELOW the target. */
const LOWER_IS_BETTER: ReadonlySet<string> = new Set(["costPerPixel", "costPerOrder", "costPerConfirmed", "costPerDelivered", "cpm", "gapPct", "duplicates", "stuck"]);
export const lowerIsBetter = (counts: string): boolean => LOWER_IS_BETTER.has(counts);

// ───────────────────────────── the period ─────────────────────────────

export interface Bounds {
  from: string;
  /** the last day of the period (may be in the future) */
  to: string;
  /** days in the whole period */
  days: number;
}

/** The period that holds `today` (an Amman day key): the day itself · the week from Sunday · the calendar month. */
export function periodBounds(period: GoalPeriod, today: string): Bounds {
  if (period === "day") return { from: today, to: today, days: 1 };
  if (period === "week") {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
    const from = addDays(today, -dow);
    return { from, to: addDays(from, 6), days: 7 };
  }
  const from = `${today.slice(0, 8)}01`;
  const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const to = addDays(next, -1);
  return { from, to, days: daysBetween(from, to) + 1 };
}

/** How much of the period has passed, in days: the full days before today plus today's fraction of its day (so a goal is not «behind» at 8am for not having today's whole share). */
export function elapsedDays(b: Bounds, now: Date): number {
  const today = ammanKey(now);
  const c = ammanClock(now);
  const done = Math.min(Math.max(daysBetween(b.from, today), 0), b.days);
  const frac = (c.hour * 60 + c.minute) / 1440;
  return Math.min(done + frac, b.days);
}

// ───────────────────────────── the state ─────────────────────────────

export interface GoalInput {
  counts: string;
  target: number;
  period: GoalPeriod;
}

export interface GoalReading {
  /** what has been reached in the period (null: not known) */
  reached: number | null;
  /** what should be reached by now to be on pace (flows only) */
  expected: number | null;
  /** what is left to reach */
  left: number | null;
  /** what is needed per remaining day to still get there (flows only) */
  neededPerDay: number | null;
  /** what we do per day so far (flows only) */
  perDay: number | null;
  /** days left including today's rest */
  daysLeft: number;
  /** the whole share of the target already reached, 0..1 (capped), null when not known */
  fraction: number | null;
  state: GoalState;
  bounds: Bounds;
}

const AHEAD = 1.05;
const BEHIND = 0.9;
const r1 = (n: number) => Math.round(n * 10) / 10;

export function readGoal(g: GoalInput, reached: number | null, now: Date): GoalReading {
  const bounds = periodBounds(g.period, ammanKey(now));
  const el = elapsedDays(bounds, now);
  const daysLeft = Math.max(bounds.days - el, 0);
  const unknown: GoalReading = { reached: null, expected: null, left: null, neededPerDay: null, perDay: null, daysLeft, fraction: null, state: "unknown", bounds };
  if (reached === null || !Number.isFinite(reached) || !(g.target > 0)) return unknown;
  const kind = countKind(g.counts);
  if (kind === "level") {
    // a rate or a cost is judged against the target as it is
    const lower = lowerIsBetter(g.counts);
    const ratio = reached / g.target;
    const state: GoalState = lower ? (ratio <= 1 ? "reached" : ratio <= 1.1 ? "pace" : "behind") : ratio >= 1 ? "reached" : ratio >= BEHIND ? "pace" : "behind";
    return { ...unknown, reached, fraction: Math.min(Math.max(lower ? (ratio > 0 ? 1 / ratio : 1) : ratio, 0), 1), state };
  }
  const expected = (g.target * el) / bounds.days;
  const left = Math.max(g.target - reached, 0);
  const neededPerDay = daysLeft > 0.05 ? left / daysLeft : null;
  const perDay = el >= 0.25 ? reached / el : null;
  const fraction = Math.min(reached / g.target, 1);
  let state: GoalState;
  if (reached >= g.target) state = "reached";
  else if (el < 0.05 || expected <= 0) state = "pace";
  else state = reached >= expected * AHEAD ? "ahead" : reached >= expected * BEHIND ? "pace" : "behind";
  return { reached, expected: r1(expected), left, neededPerDay: neededPerDay === null ? null : r1(neededPerDay), perDay: perDay === null ? null : r1(perDay), daysLeft: r1(daysLeft), fraction, state, bounds };
}

export const STATE_AR: Record<GoalState, string> = { ahead: "قدّام", pace: "ماشيين صح", behind: "متأخرين", reached: "وصلنا", unknown: "مش معروف" };

/** The pace line under the bar: «لازم 620 باليوم، وإحنا على 540». Nothing known → «—». */
export function paceLine(r: GoalReading, unit: string | null | undefined, counts: string): string {
  const u = unit ? ` ${unit}` : "";
  const f = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: n >= 100 ? 0 : 1 }).format(n);
  if (r.state === "unknown") return "—";
  if (r.state === "reached") return "وصلنا للهدف";
  if (countKind(counts) === "level") return "";
  if (r.neededPerDay === null) return "خلص الوقت";
  const need = `لازم ${f(r.neededPerDay)}${u} باليوم`;
  return r.perDay === null ? need : `${need}، وإحنا على ${f(r.perDay)}`;
}

// ───────────────────────────── the sentence ─────────────────────────────

export interface GoalSentenceIn {
  period: string;
  target: number | string | null;
  name: string | null;
  scope?: string;
  ifBehind: string;
}

const fmtTarget = (t: number | string | null) => (t === null || t === "" ? "…" : new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(t)));

/** «هدف (أسبوعي): نوصل (5000) (لايك) على (كل شي)، وإذا تأخرنا (اقترح خطة)» as plain text. */
export function goalSentence(g: GoalSentenceIn): string {
  const per = PERIOD_AR[g.period as GoalPeriod] ?? "…";
  const ifb = IF_BEHIND_AR[g.ifBehind as GoalIfBehind] ?? "…";
  return `هدف (${per}): نوصل ${fmtTarget(g.target)} ${g.name || "…"} على ${!g.scope || g.scope === "all" ? "كل شي" : g.scope}، وإذا تأخرنا ${ifb}`;
}

// ───────────────────────────── is it sound ─────────────────────────────

/** The first thing wrong with a goal, in words; null when it is sound. */
export function validateGoal(g: { name: string; counts: string; target: number; period: string; ifBehind: string; ifBehindTask?: string | null }): string | null {
  if (!g.name.trim()) return "اكتب اسم الهدف";
  if (!g.counts.trim()) return "اختار شو بينعدّ";
  if (!(g.target > 0)) return "الرقم لازم يكون أكبر من صفر";
  if (!(GOAL_PERIODS as readonly string[]).includes(g.period)) return "المدّة: يومي أو أسبوعي أو شهري";
  if (!(GOAL_IF_BEHIND as readonly string[]).includes(g.ifBehind)) return "«وإذا تأخرنا» مش من الخيارات";
  if (g.ifBehind === "task" && !g.ifBehindTask) return "اختار المهمة اللي بتشتغل لما نتأخر";
  return null;
}

// ───────────────────────────── «كيف نوصل؟» ─────────────────────────────

export interface PlanStep {
  /** the piece key (src/core/pieces.ts) */
  piece: string;
  slots: Record<string, string>;
}

/**
 * The plan the site proposes when a goal is behind: a small task as pieces — read how far we are, compare with the pace, and tell the owner. It is a DRAFT: nothing runs before the owner says yes.
 * Made by code from the goal's own numbers (no model, no guess); the owner edits it as any task.
 */
export function planFor(g: { name: string; counts: string; period: string }, r: GoalReading): { title: string; why: string; steps: PlanStep[] } {
  const per = PERIOD_THIS[g.period as GoalPeriod] ?? "";
  const why = r.state === "behind" && r.neededPerDay !== null ? `متأخرين عن هدف «${g.name}» ${per}. لازم ${r.neededPerDay} باليوم عشان نلحق.` : `خطة للوصول لهدف «${g.name}» ${per}.`;
  return {
    title: `نلحق هدف ${g.name}`,
    why,
    steps: [
      { piece: "calc", slots: { metric: isSiteNumber(g.counts) ? g.counts : `counter:${g.counts}` } },
      { piece: "compare", slots: { with: g.period === "day" ? "مبارح" : g.period === "week" ? "الأسبوع الماضي" : "آخر 7 أيام" } },
      { piece: "notify", slots: { how: "برنّة" } },
    ],
  };
}

// ───────────────────────────── where the number comes from ─────────────────────────────

export type GoalSource = "meta" | "truth" | "estimate" | "agent";
const META_KEYS: ReadonlySet<string> = new Set(["spend", "pixelPurchases", "costPerPixel", "cpm", "ctr"]);
const ESTIMATE_KEYS: ReadonlySet<string> = new Set(["expectedRevenue", "expectedShipping", "expectedProfit", "stockCover"]);
/** The badge of a goal's number: Meta's own, the OMS truth, an estimate, or a counter an agent pushes. */
export const goalSource = (counts: string): GoalSource => (!isSiteNumber(counts) ? "agent" : META_KEYS.has(counts) ? "meta" : ESTIMATE_KEYS.has(counts) ? "estimate" : "truth");
export const GOAL_SOURCE_AR: Record<GoalSource, string> = { meta: "ميتا", truth: "حقيقي", estimate: "تقدير", agent: "من الوكيل" };

/** «ليش؟» of a goal's number, in words: what it adds up, how the pace is judged. */
export function goalWhy(counts: string, period: string): { formula: string; meaning: string } {
  const per = PERIOD_THIS[period as GoalPeriod] ?? "";
  if (countKind(counts) === "level") return { formula: `الرقم ${per} نفسه، مقابل الهدف`, meaning: lowerIsBetter(counts) ? "هاد رقم بدنا إياه ينزل: تحت الهدف أحسن." : "هاد رقم نسبة: بنحكم عليه مباشرة مقابل الهدف، مش بالمجموع." };
  return {
    formula: isSiteNumber(counts) ? `مجموع الرقم من أول ${per.replace("هال", "")} لهلق` : `مجموع أيام العدّاد من أول ${per.replace("هال", "")} لهلق`,
    meaning: "المتوقع لهلق = الهدف × الجزء اللي مرّ من المدّة. أقل من 90٪ منه = متأخرين، وفوق 105٪ = قدّام. الناقص بنكتبه «—»، ما بنخمّن.",
  };
}
