/**
 * CARDS BUILT BY THE SITE'S OWN CODE (v7 · step 6, D251) — pure. A card that used to be written by an agent every day is now built from the site's own numbers, with no model: the code counts, the card says. Each card
 * carries where it came from as data (`built_by`: the job and the sources, src/core/result-cards.ts). A number that cannot be read is «—» (null), never zero; a limit the owner has not typed judges nobody.
 *
 *   morning — «أرقام أمس»: the account's spend, confirmed orders and cost per confirmed order, the same figures as the morning report (one source in code).
 *   production — «بطاقة الإنتاج وعدّ البنك»: ready videos per product, who is under the low-bank limit, and what the pieces are short of (the shortfall comes from «المشهد»'s door 2-ك: «—» until it exists).
 */
import { costPerConfirmedText, spendText } from "./morning-text";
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
    ...(first ? { warn: `${nameOf(first)}: ${first.ready}${under!.length > 1 ? " وغيره" : ""}`.slice(0, 60) } : {}),
  };
}

/**
 * What the home screen shows (owner decision 11/12, 13 Dec): the cards of the media buyer's home are built by code and kept as a snapshot, so the screen reads ONE stored value and runs no query of its own. Nothing
 * here goes to Telegram and nothing goes to the results board. «اللي صار أمس وبالليل» is `morning`; «اللي صار اليوم» (end of day, D256) is `evening`.
 */
export interface HomeCardSet {
  /** the Amman day the cards were built for (null = none yet) */
  day: string | null;
  /** the cards as stored (checked again when read: `readCards`) */
  cards: unknown[];
  /** D342: the owner built it by hand («ابنيها هلق»): the scheduled build of the day replaces it (a hand build is the day so far, not the day) */
  manual?: true;
}
export interface HomeCards {
  morning: HomeCardSet;
  evening: HomeCardSet;
}
const emptySet = (): HomeCardSet => ({ day: null, cards: [] });
export const DEFAULT_HOME_CARDS: HomeCards = { morning: emptySet(), evening: emptySet() };
function setOf(raw: unknown): HomeCardSet {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptySet();
  const o = raw as Record<string, unknown>;
  const day = typeof o.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : null;
  return { day, cards: day && Array.isArray(o.cards) ? o.cards.slice(0, 3) : [], ...(day && o.manual === true ? { manual: true as const } : {}) };
}
export function homeCardsOf(raw: unknown): HomeCards {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { morning: emptySet(), evening: emptySet() };
  const o = raw as Record<string, unknown>;
  return { morning: setOf(o.morning), evening: setOf(o.evening) };
}

export const MORNING_BUILT_BY: CardBuiltBy = { job: "cards.morning", from: ["oms", "meta"] };
export const EVENING_BUILT_BY: CardBuiltBy = { job: "cards.evening", from: ["oms", "meta"] };

export interface MorningFigures {
  /** the account's spend in dollars; null = unknown (a currency has no rate) */
  spend: number | null;
  /** is there any spend row for the day at all */
  hasSpendRows: boolean;
  /** is there any order row (product truth) for the day: without one the orders are unknown, not zero */
  hasOrderRows: boolean;
  orders: number;
  confirmed: number;
  /** orders of the day that have matured */
  mature: number;
  /** true when the order system has not answered for over 3 hours: its figures are an estimate (src/core/freshness.ts) */
  estimate: boolean;
}

/** The morning card: yesterday's spend, confirmed orders, and the cost of a confirmed order — the same words as the morning report's first line. An estimate says so in its warning. */
export function morningCard(f: MorningFigures): CardInputT {
  const spend = spendText(f.spend, f.hasSpendRows);
  const cost = costPerConfirmedText({ spend: f.hasSpendRows ? f.spend : null, confirmed: f.confirmed, orders: f.orders, matureOrders: f.mature });
  const dash = (v: string) => (v === "—" ? undefined : v);
  return {
    kind: "summary",
    key: "morning:account",
    title: "أرقام أمس",
    state: "fyi",
    facts: [
      { label: "الصرف", value: dash(spend), source: "ميتا" },
      { label: "مؤكد من الطلبات", value: f.hasOrderRows ? `${f.confirmed} من ${f.orders}` : undefined, source: "نظام الطلبات" },
      { label: "تكلفة المؤكد", value: dash(cost), source: "ميتا + نظام الطلبات" },
    ],
    ...(f.estimate ? { warn: "تقدير: نظام الطلبات ما ردّ من فترة" } : {}),
  };
}

/**
 * The end-of-day card «اللي صار اليوم» (owner decision 12, D256): the same three figures as the morning card, for the day that is ending — one function, so the two cards can never word a figure differently. Built at the end of the day
 * from what the site holds then, so the title says so; an estimate says so in its warning. No model words it yet (the model setting is a later step): the numbers speak.
 */
export function eveningCard(f: MorningFigures): CardInputT {
  const base = morningCard(f);
  return { ...base, key: "evening:account", title: "أرقام اليوم لحد هلأ" };
}
