/**
 * «طابق الأرقام» (D348, the owner's order 16/12: «الأرقام كلها غلط» — match every number with the ads manager and the order system for the SAME period) — pure.
 * One line per product: the three sides of the same days, side by side.
 *   ميتا      — what Meta says: its spend as Meta reports it (no fee), the pixel's purchases, and spend ÷ purchases.
 *   الموقع    — what the site judges by: Meta's spend plus the card's fee, over the orders it counts.
 *   النظام    — what the order system says: the orders that came in, and the orders it confirmed (by the day of the confirmation).
 * Every cost says how it was worked out; the reasons for a gap are SENTENCES the code writes from the numbers it holds (never a guess): a missing number says why it is missing.
 * Reads the numbers set the Numbers screen already computes (`NumbersSet`), so this table cannot disagree with that screen — it explains it.
 */
import type { NumbersSet } from "./numbers";
import { BASIS_AR, type NumberBasis } from "./country-rules";

export interface CompareInput {
  key: string;
  name: string;
  /** SY · JO … or null */
  market: string | null;
  set: NumbersSet;
  /** the card's fee as a fraction (0.01) */
  fee: number;
  /** the owner's «real cost = pixel cost × this» of the market */
  factor: number;
  basis: NumberBasis;
  /** currencies of the window with no rate (said only when THIS line's spend is not known) */
  missingRates?: readonly string[];
}

export interface CompareLine {
  key: string;
  name: string;
  market: string | null;
  meta: { spend: number | null; orders: number | null; cost: number | null };
  site: { spend: number | null; orders: number | null; cost: number | null; costBasis: string; /** the number the night judge decides by in this market (the owner's rule) */ judgedBy: string };
  oms: { orders: number | null; confirmed: number | null; costNew: number | null; costConfirmed: number | null };
  /** the pixel's cost × the owner's factor (the «real cost» the rules use under «meta_ratio» and «mixed» when the order system names no ad) */
  realCost: number | null;
  basis: NumberBasis;
  /** the pixel's purchases against the order system's new orders, in percent ((pixel − system) ÷ system); null when either is not known */
  ordersDiffPct: number | null;
  /** why the three sides differ, one sentence each, in the owner's words */
  why: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const div = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : r2(a / b));
const pctWords = (n: number) => `${Math.abs(Math.round(n))}%`;

export function compareLine(i: CompareInput): CompareLine {
  const s = i.set;
  const why: string[] = [];
  const metaSpend = s.spend === null ? null : r2(s.spend / (1 + i.fee));
  const unknownSpend = s.spend === null;

  if (unknownSpend && i.missingRates?.length) why.push(`صرف بعملة بلا سعر (${i.missingRates.join("، ")}): الصرف وكل تكلفة عليه «—» لحد ما تكتب السعر.`);
  else if (unknownSpend) why.push("ما في صرف ميتا للفترة (أو لسا ما انسحب)، فكل تكلفة «—».");
  if (i.fee > 0 && metaSpend !== null) why.push(`الصرف بالموقع = صرف ميتا + رسوم البطاقة (${r2(i.fee * 100)}%)، فهو أعلى من رقم مدير الإعلانات بنفس النسبة.`);

  if (s.gapPct !== null && s.pixelPurchases !== null && s.ordersIn !== null && Math.abs(s.gapPct) >= 5) {
    why.push(
      s.gapPct > 0
        ? `البكسل عدّ ${pctWords(s.gapPct)} أكتر من طلبات نظام الطلبات (${s.pixelPurchases} مقابل ${s.ordersIn}): ممكن لأنو البكسل بيعدّ كل شراء حتى المكرر وما بيعرف اللي انلغى.`
        : `البكسل عدّ ${pctWords(s.gapPct)} أقل من طلبات نظام الطلبات (${s.pixelPurchases} مقابل ${s.ordersIn}): ممكن في طلبات دخلت من غير ما يلتقطها البكسل (واتساب أو مباشرة أو متصفح بيمنع التتبّع).`,
    );
  }
  if (s.duplicates !== null && s.duplicates > 0) why.push(`${s.duplicates} من طلبات النظام زبون مكرر (نفس الزبون أكتر من طلب).`);
  if (s.confirmedDay !== null && s.ordersIn !== null && s.ordersIn > 0 && s.confirmedDay !== s.ordersIn) {
    why.push(`المؤكد (${s.confirmedDay}) بيتحسب بيوم التأكيد مش بيوم دخول الطلب، فما بيطابق الطلبات الجديدة (${s.ordersIn}) حتى لو كلها تأكدت.`);
  }
  if (s.ordersIn === null && s.pixelPurchases !== null) why.push("نظام الطلبات ما إلو طلبات للفترة (أو الربط واقف): تكلفة الموقع «—»، وما عند ميتا غير شراء البكسل.");
  if (s.pixelPurchases === null && s.ordersIn !== null) why.push("البكسل ما عدّ شي للفترة: تكلفة ميتا «—» وتكلفة الموقع من طلبات النظام.");

  // the site's own cost is the one the Numbers screen shows (spend with the fee ÷ the orders that came in); the rule that judges a country may use another number, and the line says which
  const costBasis = "الصرف مع رسوم البطاقة ÷ طلبات نظام الطلبات الجديدة (نفس رقم شاشة الأرقام)";
  const judgedBy = i.basis === "meta_ratio" ? `${BASIS_AR[i.basis]} (× ${i.factor})` : BASIS_AR[i.basis];

  return {
    key: i.key,
    name: i.name,
    market: i.market,
    meta: { spend: metaSpend, orders: s.pixelPurchases, cost: div(metaSpend, s.pixelPurchases) },
    site: { spend: s.spend, orders: s.ordersIn, cost: s.costPerOrder, costBasis, judgedBy },
    oms: { orders: s.ordersIn, confirmed: s.confirmedDay, costNew: s.costPerOrder, costConfirmed: s.costPerConfirmedDay },
    realCost: s.costPerPixel === null ? null : r2(s.costPerPixel * i.factor),
    basis: i.basis,
    ordersDiffPct: s.gapPct,
    why,
  };
}


// ───────────────────────────── per ad account: the site's spend against Meta's own total ─────────────────────────────

/** the owner's limit (16/12): the site and Meta may differ by less than this many percent before the site may say «كامل» */
export const MAX_DIFF_PCT = 5;

export type AccountState = "ok" | "off" | "missing" | "none";
export interface AccountLine {
  metaId: string;
  name: string;
  market: string | null;
  /** Meta's own total of the days (its account-level numbers), dollars; null = not known (no rate) */
  meta: number | null;
  /** what the site holds for the same days: the sum of the account's ads and the part no ad explained, dollars */
  site: number | null;
  /** (site − meta) ÷ meta × 100; null when either is not known or Meta says zero */
  diffPct: number | null;
  /** the part of the site's spend that no ad explained (kept as «residual» when the pull ran): it is in `site`, but not placed on a campaign; null = not known */
  unplaced: number | null;
  /** ok = under the limit · off = over it · missing = Meta has spend and the site has none of it (the account was not pulled for these days) · none = nobody has spend */
  state: AccountState;
  why: string;
}

export function accountLine(i: { metaId: string; name: string; market: string | null; meta: number | null; site: number | null; unplaced?: number | null; missingRate?: boolean }): AccountLine {
  const base = { metaId: i.metaId, name: i.name, market: i.market, unplaced: i.unplaced === undefined || i.unplaced === null ? null : r2(i.unplaced) };
  if (i.missingRate || i.meta === null || i.site === null) return { ...base, meta: i.meta, site: i.site, diffPct: null, state: "off", why: "عملة الحساب بلا سعر: ما بنقدر نقارن بالدولار." };
  const meta = r2(i.meta);
  const site = r2(i.site);
  if (meta === 0 && site === 0) return { ...base, meta, site, diffPct: null, state: "none", why: "ما في صرف بهالفترة عند ميتا ولا عند الموقع." };
  if (meta > 0 && site === 0) return { ...base, meta, site, diffPct: -100, state: "missing", why: "ميتا فيه صرف للحساب والموقع ما انسحب إلو شي بهالأيام: الحساب ما انسحب (افتح «الصحة» لسبب ميتا)." };
  if (meta === 0) return { ...base, meta, site, diffPct: null, state: "off", why: "الموقع عنده صرف والحساب عند ميتا صفر: أيام قديمة انمسحت أو حساب تاني." };
  const diffPct = Math.round(((site - meta) / meta) * 1000) / 10;
  const ok = Math.abs(diffPct) < MAX_DIFF_PCT;
  const unplacedNote = base.unplaced !== null && site > 0 && base.unplaced / site >= 0.1 ? ` منو ${base.unplaced}$ (${Math.round((base.unplaced / site) * 100)}%) ما انربط بحملة: «مطابق» بالمجموع بس.` : "";
  return { ...base, meta, site, diffPct, state: ok ? "ok" : "off", why: ok ? `الفرق ${Math.abs(diffPct)}% (أقل من ${MAX_DIFF_PCT}%).${unplacedNote}` : `الفرق ${Math.abs(diffPct)}% (فوق ${MAX_DIFF_PCT}%): ${site < meta ? "الموقع ناقصو أيام أو إعلانات من هالحساب" : "الموقع عنده أكتر من ميتا لنفس الأيام"}.` };
}

/** the whole table is «كامل» only when every account with spend is under the limit (an account that was never pulled is not «كامل») */
export const allWithin = (lines: readonly AccountLine[]): boolean => lines.every((l) => l.state === "ok" || l.state === "none");

/** one number of the pull: an account's spend of one day at one level, in dollars (null = the currency has no rate) */
export interface SpendPart {
  acct: string;
  day: string;
  level: "ad" | "adset" | "campaign" | "account";
  /** the part no ad explained (`residual:<account>`, kept at the ad level when the pull ran) */
  residual: boolean;
  usd: number | null;
}
const FINEST = ["ad", "adset", "campaign"] as const;

/**
 * Meta's own total (the account-level rows) against what the site holds, per account — the same rule the Numbers screen reads by: for each day the FINEST level that day has (ad, else ad set, else campaign). An account with a part in a currency
 * that has no rate is not compared (never a partial sum). Pure: the caller read the rows and converted them to dollars.
 */
export function foldAccounts(accounts: readonly { metaId: string; name: string; market: string | null }[], parts: readonly SpendPart[]): AccountLine[] {
  return accounts.map((a) => {
    const mine = parts.filter((p) => p.acct === a.metaId);
    if (mine.some((p) => p.usd === null)) return accountLine({ ...a, meta: null, site: null, missingRate: true });
    const meta = mine.filter((p) => p.level === "account").reduce((t, p) => t + (p.usd ?? 0), 0);
    let site = 0;
    let unplaced = 0;
    for (const day of new Set(mine.map((p) => p.day))) {
      const today = mine.filter((p) => p.day === day);
      const level = FINEST.find((l) => today.some((p) => p.level === l));
      for (const p of today) {
        if (p.level !== level) continue;
        site += p.usd ?? 0;
        if (p.residual) unplaced += p.usd ?? 0;
      }
    }
    return accountLine({ ...a, meta, site, unplaced });
  });
}
