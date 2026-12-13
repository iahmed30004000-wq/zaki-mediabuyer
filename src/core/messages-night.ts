/**
 * THE NIGHT LINE OF THE MESSAGE CAMPAIGNS (v7 · step 5 change 2, D255) — pure. The owner's decision 3 of 13 Dec: ONE run a night, one line per message campaign — page · spend · orders · cost per order. No checks
 * during the day and no limit to cross. The spend is Meta's (the ads manager); the orders are the replies system's own count for that page (its analytics), NOT the order system's: this line is a report only, and no
 * ad round and no ChangeSet may read it (decisions on a campaign stand on confirmed or delivered orders). A number that could not be read is «—», never zero; a cost per order needs both numbers and at least one order.
 */
import { fmt } from "@/lib/format";

export interface NightLine {
  /** the page(s) the campaign's ad sets run on, by name (or by code when the site has no name) */
  page: string;
  /** the day's spend in dollars; null = unknown (no spend row, or a currency with no rate) */
  spendUsd: number | null;
  /** the day's orders the replies system counted for that page; null = it could not say */
  orders: number | null;
}

/** The cost of one order: only when both numbers are known and at least one order came. */
export function costPerOrder(spendUsd: number | null, orders: number | null): number | null {
  if (spendUsd === null || orders === null || !(orders > 0)) return null;
  return Math.round((spendUsd / orders) * 100) / 100;
}

const money = (v: number | null) => (v === null ? "—" : fmt(v, "$"));

/** One campaign's line: «الصفحة · الصرف · الطلبات · تكلفة الطلب». */
export function nightLineText(l: NightLine): string {
  return `${l.page} · صرف ${money(l.spendUsd)} · طلبات ${l.orders === null ? "—" : l.orders} · تكلفة الطلب ${money(costPerOrder(l.spendUsd, l.orders))}`;
}

/** The whole night report: a heading, one line per campaign, and where the orders come from. With no message campaign there is nothing to say (the report is kept, marked empty, and never listed). */
export function nightReportText(lines: readonly NightLine[], dateAr: string, cut = 0): { text: string; empty: boolean } {
  if (!lines.length) return { text: `حملات الرسائل — ${dateAr}\nما في حملات رسائل بهاليوم.`, empty: true };
  return {
    text: [`حملات الرسائل — ${dateAr}`, ...lines.map((l, i) => `${i + 1}) ${nightLineText(l)}`), ...(cut > 0 ? [`+${cut} حملات ما انعرضت`] : []), "الصرف لحد آخر سحب من إدارة الإعلانات (ممكن يكون ناقص آخر ساعة).", "الطلبات من عدّ نظام الردود للصفحة (تحليلاتو هو)، مش من نظام الطلبات: هاد تقرير بس."].join("\n"),
    empty: false,
  };
}
