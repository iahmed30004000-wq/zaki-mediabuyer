/**
 * CARDS BUILT BY THE SITE'S OWN CODE (v7 · step 6, D251) — pure. A card that used to be written by an agent every day is now built from the site's own numbers, with no model: the code counts, the card says. Each card
 * carries where it came from as data (`built_by`: the job and the sources, src/core/result-cards.ts). A number that cannot be read is «—» (null), never zero; a limit the owner has not typed judges nobody.
 *
 *   production — «بطاقة الإنتاج وعدّ البنك»: ready videos per product, who is under the low-bank limit, and what the pieces are short of (the shortfall comes from «المشهد»'s door 2-ك: «—» until it exists).
 */
import type { CardBuiltBy, CardInputT } from "./result-cards";

/** The video bank's «ready» status is the one count of the production card (the coordinator's proposal for the one source: this site's bank; the owner names it — D251). */
export const BANK_READY_STATUS = "ready";

export interface BankRow {
  productCode: string;
  /** the product's Arabic name when the site has one */
  name: string | null;
  ready: number;
}

export interface ProductionSettings {
  /** the key of the task whose runs carry the card (typed on the site; empty = the card is built but not posted) */
  taskKey: string | null;
  /** «تحت الحد»: fewer ready videos than this is low. Typed by the owner; empty = nobody is judged */
  lowLimit: number | null;
}
export const DEFAULT_PRODUCTION: ProductionSettings = { taskKey: null, lowLimit: null };

export function productionSettingsOf(raw: unknown): ProductionSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_PRODUCTION;
  const o = raw as Record<string, unknown>;
  const key = typeof o.taskKey === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(o.taskKey.trim()) ? o.taskKey.trim() : null;
  const low = typeof o.lowLimit === "number" && Number.isFinite(o.lowLimit) && o.lowLimit > 0 && o.lowLimit <= 100_000 ? Math.floor(o.lowLimit) : null;
  return { taskKey: key, lowLimit: low };
}

export const PRODUCTION_BUILT_BY: CardBuiltBy = { job: "cards.production", from: ["video_bank", "almashhad"] };

const nameOf = (r: BankRow) => (r.name?.trim() ? r.name.trim() : r.productCode);

/** The production card: three facts at most — the ready total, who is under the limit, and the shortfall of pieces («—» until the door of «المشهد» exists). */
export function productionCard(rows: readonly BankRow[], low: number | null): CardInputT {
  const total = rows.reduce((n, r) => n + r.ready, 0);
  const under = low === null ? null : rows.filter((r) => r.ready < low).sort((a, b) => a.ready - b.ready || a.productCode.localeCompare(b.productCode));
  const first = under?.[0];
  return {
    kind: "summary",
    key: "production:bank",
    title: "الإنتاج وعدّ البنك",
    state: under?.length ? "needs_decision" : "fyi",
    facts: [
      { label: "جاهز بالبنك", value: String(total), source: "بنك الفيديو" },
      { label: "تحت الحد", value: under === null ? undefined : String(under.length), source: "بنك الفيديو" },
      // the pieces each product is short of are read from «المشهد» (order 2-ك); until its door exists the line is «—»
      { label: "ناقص من القطع", source: "المشهد" },
    ],
    ...(first ? { warn: `${nameOf(first)}: ${first.ready}${under!.length > 1 ? ` و${under!.length - 1} غيره` : ""}`.slice(0, 60) } : {}),
  };
}
