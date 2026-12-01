/** S4 — the two small helpers for «ناقص سعر صرف», apart from the money math (`decimal.js`): a screen that only joins the lists of missing currencies does not carry the decimal library. `currency.ts` says them again. */

/** Sorted, once each — for the lists of missing currencies that travel together. */
export const mergeMissing = (...lists: (readonly string[] | string | null | undefined)[]): string[] =>
  [...new Set(lists.flatMap((l) => (!l ? [] : typeof l === "string" ? l.split(",") : [...l])).filter(Boolean))].sort();

/** «ناقص سعر صرف: EGP، SYP» — the one sentence every screen and report says. */
export const missingRateText = (codes: readonly string[]): string => `ناقص سعر صرف: ${codes.join("، ")}`;
