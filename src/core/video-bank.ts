/**
 * STEP 16 · THE VIDEO BANK'S LIFETIME NUMBERS AND ITS VERDICTS — pure.
 *
 * A video's numbers are over its WHOLE run (every ad that used it, every day), summed from the per-ad per-day rows of `creative-performance.ts`:
 * how many ads used it, its sales (a sale is a confirmed order) and its spend, and from them its cost per sale. A cost is the ratio of the sums, never an average of days;
 * a figure that cannot be told is `null`, never 0.
 *
 * The verdict follows the owner's three definitions (note §3.2), written as ONE set of limits. None of the limits has a value here: the site PROPOSES them from his own history
 * and they count only after he approves. Until then every video is «بلا حكم» — nothing is judged on a guess.
 *   ناجح   = at least `successMinSales` sales over its run, at a cost per sale of `successMaxCost` or less
 *   فاشل   = `failDays` days in a row spending with no sale, or a cost per sale of `failMinCost` or more
 *   مظلوم  = an ad of it was stopped while spending under `wrongedSharePct` percent of its ad set's spend
 * A video that is neither is «عم يتجرّب» (it has spent) or «جديد» (it has not).
 */
import type { CreativeRow } from "./creative-performance";
import { addDays } from "./dates";

export interface VideoLimits {
  successMinSales: number | null;
  successMaxCost: number | null;
  failDays: number | null;
  failMinCost: number | null;
  wrongedSharePct: number | null;
}
export const NO_LIMITS: VideoLimits = { successMinSales: null, successMaxCost: null, failDays: null, failMinCost: null, wrongedSharePct: null };

export type VideoVerdict = "new" | "testing" | "success" | "wronged" | "failed";
export const VERDICT_AR: Record<VideoVerdict, string> = { new: "جديد", testing: "عم يتجرّب", success: "ناجح", wronged: "مظلوم", failed: "فاشل" };

export interface Lifetime {
  /** the video's code (the creative code of its ads) */
  code: string;
  /** how many different ads used it */
  uses: number;
  spend: number | null;
  sales: number;
  /** spend ÷ sales, or null when there is no sale or no spend figure */
  costPerSale: number | null;
  firstDay: string | null;
  lastDay: string | null;
  /** the longest run of days in a row that spent with no sale (an ad-day with no sale of its video) */
  deadDays: number;
  /** an ad of it was stopped while spending under the wronged share of its ad set (filled by the caller from the ad set's numbers), else false */
  wronged: boolean;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The lifetime of every video seen in the rows. Rows with no creative code belong to no video. */
export function lifetimes(rows: CreativeRow[]): Lifetime[] {
  const by = new Map<string, CreativeRow[]>();
  for (const r of rows) if (r.creative_code) (by.get(r.creative_code) ?? by.set(r.creative_code, []).get(r.creative_code)!).push(r);
  return [...by.entries()]
    .map(([code, rs]) => {
      const spends = rs.map((r) => r.spend_usd);
      // a currency with no rate behind a day makes the total unknown: a sum that left it out would read cheaper than it was
      const spend = spends.every((s) => s === null) || rs.some((r) => r.rate_missing) ? null : r2(spends.reduce<number>((n, s) => n + (s ?? 0), 0));
      const sales = rs.reduce((n, r) => n + r.confirmed, 0);
      // a day of the video: the sum over its ads on that day
      const perDay = new Map<string, { spend: number; sales: number; pending: number }>();
      for (const r of rs) {
        const d = perDay.get(r.date) ?? { spend: 0, sales: 0, pending: 0 };
        d.spend += r.spend_usd ?? 0;
        d.sales += r.confirmed;
        // orders the OMS has not decided yet may still be sales: such a day is not a dead one
        d.pending += Math.max(0, r.orders - r.mature_orders);
        perDay.set(r.date, d);
      }
      const days = [...perDay.keys()].sort();
      let dead = 0;
      let run = 0;
      let prev: string | null = null;
      for (const day of days) {
        const d = perDay.get(day)!;
        const consecutive = prev !== null && addDays(prev, 1) === day;
        if (d.spend > 0 && d.sales === 0 && d.pending === 0) run = consecutive || run === 0 ? run + 1 : 1;
        else run = 0;
        dead = Math.max(dead, run);
        prev = day;
      }
      return { code, uses: new Set(rs.map((r) => r.ad_id)).size, spend, sales, costPerSale: spend !== null && sales > 0 ? r2(spend / sales) : null, firstDay: days[0] ?? null, lastDay: days[days.length - 1] ?? null, deadDays: dead, wronged: false };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

/** True when an ad's run was cut while it spent under the share of its ad set's spend (a share of null = not typed = never wronged). */
export function wrongedRun(run: { adSpend: number; adSetSpend: number; stopped: boolean }, limits: VideoLimits): boolean {
  if (limits.wrongedSharePct === null || !run.stopped || !(run.adSetSpend > 0)) return false;
  return (run.adSpend / run.adSetSpend) * 100 < limits.wrongedSharePct;
}

/** The verdict of one video, or null when the owner has not approved the limits it needs: nothing is judged on a guess. */
export function verdictOf(life: Lifetime, limits: VideoLimits | null): VideoVerdict | null {
  if (!limits) return null;
  const spent = (life.spend ?? 0) > 0;
  if (limits.wrongedSharePct !== null && life.wronged) return "wronged";
  // a video that earned its success is not failed for one dead patch in its past
  if (limits.successMinSales !== null && limits.successMaxCost !== null && life.sales >= limits.successMinSales && life.costPerSale !== null && life.costPerSale <= limits.successMaxCost) return "success";
  if (limits.failDays !== null && life.deadDays >= limits.failDays) return "failed";
  if (limits.failMinCost !== null && life.costPerSale !== null && life.costPerSale >= limits.failMinCost) return "failed";
  return spent ? "testing" : "new";
}

/** A failed video is never picked as a replacement. (A video with no verdict yet — the limits not approved — is not known to have failed.) */
export const mayReplace = (verdict: VideoVerdict | null): boolean => verdict !== "failed";

// ───────────────────────────── the proposal ─────────────────────────────

export interface Proposal {
  limits: VideoLimits;
  /** how many videos stand behind each number (the owner reads it: a number from three videos is weak) */
  basedOn: { videos: number; withSales: number; days: { from: string | null; to: string | null } };
}

const quantile = (xs: number[], q: number): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return r2(s[lo]! + (s[Math.ceil(i)]! - s[lo]!) * (i - lo));
};

/**
 * What the owner's own history suggests, as the number he would then approve or edit. The METHOD is fixed (the median of the videos that sold, the upper quartile of cost, the median
 * dead-days of the videos that never sold); the NUMBERS come only from his history. Too little history (fewer than three videos with sales) proposes nothing for that limit.
 * `wrongedSharePct` is never proposed: it is a judgement of how much a stop is unfair, which is his word.
 */
export function proposeLimits(lives: Lifetime[]): Proposal {
  const sold = lives.filter((l) => l.sales > 0 && l.costPerSale !== null);
  const enough = sold.length >= 3;
  const dead = lives.filter((l) => l.sales === 0 && (l.spend ?? 0) > 0 && l.deadDays > 0).map((l) => l.deadDays);
  const days = lives.flatMap((l) => [l.firstDay, l.lastDay]).filter((d): d is string => !!d).sort();
  return {
    limits: {
      successMinSales: enough ? Math.max(1, Math.round(quantile(sold.map((l) => l.sales), 0.5)!)) : null,
      successMaxCost: enough ? quantile(sold.map((l) => l.costPerSale!), 0.5) : null,
      failDays: dead.length >= 3 ? Math.max(1, Math.round(quantile(dead, 0.5)!)) : null,
      failMinCost: enough ? quantile(sold.map((l) => l.costPerSale!), 0.75) : null,
      wrongedSharePct: null,
    },
    basedOn: { videos: lives.length, withSales: sold.length, days: { from: days[0] ?? null, to: days[days.length - 1] ?? null } },
  };
}

/** The limits as the owner reads them: sentences, one per definition; a limit not set says so. */
export function limitSentences(l: VideoLimits): string[] {
  const n = (v: number | null, f: (x: number) => string) => (v === null ? null : f(v));
  return [
    n(l.successMinSales, (m) => `«ناجح» = ${m} مبيعة أو أكتر` + (l.successMaxCost !== null ? ` وتكلفة المبيعة ${l.successMaxCost}$ أو أقل` : "") + " على طول تشغيله.") ?? "«ناجح»: ما انكتب حدّو لسا.",
    n(l.failDays, (d) => `«فاشل» = ${d} أيام ورا بعض بيصرف وما إلو مبيعة` + (l.failMinCost !== null ? `، أو تكلفة المبيعة ${l.failMinCost}$ أو أكتر.` : ".")) ?? (l.failMinCost !== null ? `«فاشل» = تكلفة المبيعة ${l.failMinCost}$ أو أكتر.` : "«فاشل»: ما انكتب حدّو لسا."),
    n(l.wrongedSharePct, (p) => `«مظلوم» = إعلانو انوقف وهو صارف أقل من ${p}% من صرف مجموعتو.`) ?? "«مظلوم»: ما انكتب حدّو لسا.",
  ];
}

/** A limit set the door accepts: every number is plain, in range, or null. */
export function parseLimits(raw: unknown): VideoLimits | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const num = (k: keyof VideoLimits, max: number, int = false): number | null | undefined => {
    const v = o[k];
    if (v === null || v === undefined) return null;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max || (int && !Number.isInteger(v))) return undefined;
    return v;
  };
  const out = { successMinSales: num("successMinSales", 100000, true), successMaxCost: num("successMaxCost", 100000), failDays: num("failDays", 365, true), failMinCost: num("failMinCost", 100000), wrongedSharePct: num("wrongedSharePct", 100) };
  if (Object.values(out).some((v) => v === undefined)) return null;
  const l = out as VideoLimits;
  // a limit of 0 would judge every video; a «ناجح» cost at or above the «فاشل» cost would overlap the two
  if (l.failDays === 0 || l.failMinCost === 0 || l.successMaxCost === 0 || l.successMinSales === 0) return null;
  if (l.successMaxCost !== null && l.failMinCost !== null && l.successMaxCost >= l.failMinCost) return null;
  return l;
}
