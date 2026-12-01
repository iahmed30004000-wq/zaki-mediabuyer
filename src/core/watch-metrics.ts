/**
 * S4 — the numbers a «metric_watch» step may watch, apart from the recipes' schemas: the screens that only list them (the rule shapes, the sentence reader…) take this file and do not carry `zod` with them.
 * `recipes.ts` says them again, so every other file keeps asking it.
 */
import type { SetKey } from "./numbers";

export interface WatchMetric {
  key: string;
  label: string;
  /** which of the numbers of the screen it reads */
  set: SetKey;
  unit: "$" | "%" | "";
  /** why it can be missing, in words (the step fails with it) */
  missing: string;
  /** the number only exists for one product (the totals row never has it): «كل المنتجات» can not be watched with it */
  perProduct?: boolean;
}

/** The short list of 04-numbers.md §3: the numbers that have a «was / now». */
export const WATCH_METRICS: readonly WatchMetric[] = [
  { key: "realCost", label: "تكلفة الطلب الحقيقي", set: "costPerOrder", unit: "$", missing: "الصرف أو الطلبات ناقصة (ميتا مش مربوطة، أو الطلبات ما انسحبت)" },
  { key: "orders", label: "الطلبات الحقيقية", set: "ordersIn", unit: "", missing: "الطلبات ما انسحبت من نظام الطلبات ولا Claude بعتها" },
  { key: "confirmRate", label: "نسبة التأكيد", set: "confirmRate", unit: "%", missing: "المؤكد والمرفوض ناقصين" },
  { key: "spend", label: "الصرف", set: "spend", unit: "$", missing: "ميتا مش مربوطة وClaude ما بعت أرقام الصرف" },
  { key: "costPerConfirmed", label: "تكلفة المؤكد", set: "costPerConfirmed", unit: "$", missing: "الصرف أو المؤكد ناقصين" },
  { key: "deliveredRate", label: "نسبة التسليم (30 يوم)", set: "deliveryRate30", unit: "%", missing: "ما في تسليم أو مرتجع مسجّل لآخر 30 يوم", perProduct: true },
];
export const WATCH_METRIC_KEYS = WATCH_METRICS.map((m) => m.key) as [string, ...string[]];
export const watchMetric = (key: string): WatchMetric | undefined => WATCH_METRICS.find((m) => m.key === key);
