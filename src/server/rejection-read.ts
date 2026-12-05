/**
 * WHY ORDERS WERE REFUSED, as the night round and the assistant read it (D218): the owner's table (code → source) and the last seven days split by source, per product and country. The numbers are the ones `loadNumbers`
 * already computed from the OMS's reason codes — nothing here counts. No customer, no note: codes and counts.
 */
import { addDays, ammanKey } from "@/core/dates";
import { REASON_AR, REJECTION_SOURCES, SOURCE_AR, rulesFrom, type RejectionSource } from "@/core/rejection";
import { loadNumbers } from "@/lib/numbers-view";
import { db } from "./db";
import { getSetting } from "./settings";

export interface RejectionView {
  /** the table in force: each code → its source (the owner can change it) */
  rules: { code: string; words: string; source: RejectionSource; source_words: string }[];
  window: { from: string; to: string };
  /** the refused orders of the window by source; null for a source the OMS has not said anything about */
  total: Record<RejectionSource, number | null>;
  per_product: { code: string; name: string; market: string | null; refused: Record<RejectionSource, number | null> }[];
}

const split = (s: { refusedAd: number | null; refusedOffer: number | null; refusedShipping: number | null; refusedOther: number | null }): Record<RejectionSource, number | null> => ({ ad: s.refusedAd, offer: s.refusedOffer, shipping: s.refusedShipping, unspecified: s.refusedOther });

export async function loadRejectionView(now = new Date()): Promise<RejectionView> {
  const today = ammanKey(now);
  const window = { from: addDays(today, -7), to: addDays(today, -1) };
  const [rules, numbers] = await Promise.all([getSetting("rejection.rules").then(rulesFrom), loadNumbers({ d: "custom", ...window }, now)]);
  return {
    rules: Object.entries(rules).map(([code, source]) => ({ code, words: REASON_AR[code] ?? code, source, source_words: SOURCE_AR[source] })),
    window,
    total: split(numbers.totals.current),
    per_product: numbers.products.filter((p) => REJECTION_SOURCES.some((s) => (split(p.current)[s] ?? 0) > 0)).map((p) => ({ code: p.code, name: p.name, market: p.market ?? null, refused: split(p.current) })),
  };
}

/** D220: the reason codes the OMS really sent in the last two months (refusal and return), so a code the table does not know can be seen and classified by the owner. Codes only. */
export async function seenReasonCodes(now = new Date()): Promise<string[]> {
  const since = new Date(now.getTime() - 62 * 86_400_000);
  const [a, b] = await Promise.all([
    db.attributedOrder.groupBy({ by: ["rejectionReason"], where: { rejectionReason: { not: null }, createdAtOms: { gte: since } } }),
    db.attributedOrder.groupBy({ by: ["returnReason"], where: { returnReason: { not: null }, createdAtOms: { gte: since } } }),
  ]);
  return [...new Set([...a.map((r) => r.rejectionReason), ...b.map((r) => r.returnReason)].filter((c): c is string => !!c))].sort();
}
