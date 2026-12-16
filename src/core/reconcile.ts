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
  /** days of the window with orders and no Meta spend pulled (the costs over orders are «ناقص» then) */
  spendGapDays?: readonly string[];
  /** currencies with no rate (the spend is not known) */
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
  /** why the three sides differ, one sentence each, in the owner's words */
  why: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const div = (a: number | null, b: number | null): number | null => (a === null || b === null || b === 0 ? null : r2(a / b));
const pctWords = (n: number) => `${Math.abs(Math.round(n))}%`;

export function compareLine(i: CompareInput): CompareLine {
  const s = i.set;
  const why: string[] = [];
  const metaSpend = s.spend === null || i.missingRates?.length ? null : r2(s.spend / (1 + i.fee));
  const unknownSpend = s.spend === null;

  if (i.missingRates?.length) why.push(`صرف بعملة بلا سعر (${i.missingRates.join("، ")}): الصرف وكل تكلفة عليه «—» لحد ما تكتب السعر.`);
  else if (unknownSpend) why.push("ما في صرف ميتا للفترة (أو لسا ما انسحب)، فكل تكلفة «—».");
  if (i.fee > 0 && metaSpend !== null) why.push(`الصرف بالموقع = صرف ميتا + رسوم البطاقة (${r2(i.fee * 100)}%)، فهو أعلى من رقم مدير الإعلانات بنفس النسبة.`);
  if (i.spendGapDays?.length) why.push(`في ${i.spendGapDays.length} يوم فيه طلبات من نظام الطلبات وما انسحب إلو صرف من ميتا: تكلفة الطلب عليهم «ناقصة» مش صغيرة.`);

  if (s.gapPct !== null && s.pixelPurchases !== null && s.ordersIn !== null && Math.abs(s.gapPct) >= 5) {
    why.push(
      s.gapPct > 0
        ? `البكسل عدّ ${pctWords(s.gapPct)} أكتر من طلبات نظام الطلبات (${s.pixelPurchases} مقابل ${s.ordersIn}): البكسل بيعدّ كل شراء حتى المكرر وما بيعرف اللي انلغى.`
        : `البكسل عدّ ${pctWords(s.gapPct)} أقل من طلبات نظام الطلبات (${s.pixelPurchases} مقابل ${s.ordersIn}): في طلبات دخلت من غير ما يلتقطها البكسل (واتساب أو مباشرة أو متصفح منع التتبّع).`,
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
    why,
  };
}

