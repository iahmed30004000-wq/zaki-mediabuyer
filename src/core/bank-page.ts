/**
 * «البنك» as ONE page (D338, the owner's drawing 16/12): the videos of the bank as cards — number, name, product, day, who made it, the status in colour, how many times it ran, its sales (the bank's own count: pixel purchases ÷ the factor the owner typed) and its whole-life cost
 * per order. Pure: the filters, the counts, the colours and the stored lifetime numbers. The page gathers (src/server/bank-page.ts) and draws (src/components/bank/).
 */
import type { AdRun } from "./bank-table";
import { lifetimeOf } from "./bank-success";
import { BANK_STATUS_AR, isBankStatus, type BankStatus } from "./bank-flow";
import { numberOf } from "./bank-states";

/** who made the video: Muse's department, the lads' department (the tag in the file name), and the test videos. «كل الفيديوهات» is both together, not a third maker. */
export const MAKER_AR = { muse: "ميوز", shabab: "الشباب", test: "تيست" } as const;
export type Maker = keyof typeof MAKER_AR;
export const isMaker = (v: unknown): v is Maker => typeof v === "string" && v in MAKER_AR;

/** the three sections of the drawing: Muse · the lads · all of them */
export const SECTIONS = ["all", "muse", "shabab"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_AR: Record<Section, string> = { all: "كل الفيديوهات", muse: "ميوز", shabab: "الشباب" };
export const isSection = (v: unknown): v is Section => typeof v === "string" && (SECTIONS as readonly string[]).includes(v);

/** the colours of the owner: success green · wronged orange · failed red; «new» and «running» are plain (the word is always beside the colour) */
export type Tone = "ok" | "warn" | "danger" | "plain";
export const STATUS_TONE: Record<BankStatus, Tone> = { new: "plain", in_ad: "plain", success: "ok", wronged: "warn", failed: "danger" };
/** the bank's own word for «in_ad» on the bank page is «شغّال» (the owner's word); the rest are the bank flow's */
export const STATUS_WORD: Record<BankStatus, string> = { ...BANK_STATUS_AR, in_ad: "شغّال" };

/** a row of the OLD bank (pushed by Claude, no flow status): it keeps its own word and the plain colour, never a guessed new status */
export const LEGACY_AR: Record<string, string> = { bank: "بالبنك", requested: "مطلوب", ready: "جاهز", uploaded: "مرفوع", testing: "بالتجربة", winner: "رابح", fatigued: "تعبان", dropped: "مرفوض" };

export interface BankCard {
  id: string;
  /** «V183», or null when the row has no number of the new bank */
  number: string | null;
  name: string;
  product: string;
  productName: string;
  /** SY · JO … or null */
  country: string | null;
  /** YYYY-MM-DD from the file name, or null */
  day: string | null;
  maker: Maker | null;
  /** the bank flow's status, or null for an old row */
  status: BankStatus | null;
  statusWord: string;
  tone: Tone;
  /** the Drive file to play inside the site */
  previewUrl: string | null;
  openUrl: string | null;
  script: string | null;
  /** the ads that used it, its orders (the pixel's purchases ÷ the owner's factor: an estimate, not the OMS's confirmed orders) and its spend over its whole life; null = not counted yet */
  uses: number | null;
  orders: number | null;
  spendUsd: number | null;
  /** spend ÷ orders over the whole life; null when either is not known or there is no order */
  costPerOrder: number | null;
}

export interface Filters {
  country: string | "all";
  product: string | "all";
  status: BankStatus | "all";
  section: Section;
}
export const NO_FILTERS: Filters = { country: "all", product: "all", status: "all", section: "all" };

export function filtersOf(q: { bcountry?: string; product?: string; status?: string; section?: string }): Filters {
  return {
    country: q.bcountry && /^[A-Za-z]{2}$/.test(q.bcountry) ? q.bcountry.toUpperCase() : "all",
    product: q.product && /^[A-Za-z0-9_]{1,40}$/.test(q.product) ? q.product : "all",
    status: isBankStatus(q.status) ? q.status : "all",
    section: isSection(q.section) ? q.section : "all",
  };
}

const inSection = (c: BankCard, s: Section) => s === "all" || c.maker === s;
/** the cards that pass every filter EXCEPT the one named (so each chip's count says what pressing it would show) */
export function cardsFor(cards: readonly BankCard[], f: Filters, except?: keyof Filters): BankCard[] {
  return cards.filter(
    (c) =>
      (except === "country" || f.country === "all" || c.country === f.country) &&
      (except === "product" || f.product === "all" || c.product === f.product) &&
      (except === "status" || f.status === "all" || c.status === f.status) &&
      (except === "section" || inSection(c, f.section)),
  );
}

export function countsOf(cards: readonly BankCard[], f: Filters) {
  const status: Record<string, number> = {};
  for (const c of cardsFor(cards, f, "status")) if (c.status) status[c.status] = (status[c.status] ?? 0) + 1;
  const section: Record<Section, number> = { all: 0, muse: 0, shabab: 0 };
  for (const c of cardsFor(cards, f, "section")) {
    section.all++;
    if (c.maker === "muse" || c.maker === "shabab") section[c.maker]++;
  }
  return { status, section };
}

/** newest first (the day in the name, then the number), so what came in today is on top */
export const newestFirst = (a: BankCard, b: BankCard) => (b.day ?? "").localeCompare(a.day ?? "") || (numberOf(b.number) ?? 0) - (numberOf(a.number) ?? 0) || a.name.localeCompare(b.name);

// ───────────────────────────── the stored lifetimes ─────────────────────────────

/** one video's whole life as the last «حدّث» saw it */
export interface Life {
  uses: number;
  orders: number | null;
  spendUsd: number | null;
}
export interface StoredLives {
  /** ISO time of the pass that wrote it; null = never */
  builtAt: string | null;
  lives: Record<string, Life>;
}
export const EMPTY_LIVES: StoredLives = { builtAt: null, lives: {} };
export const lifeKey = (product: string, number: number, country: string) => `${product.toUpperCase()}|${number}|${country.toUpperCase()}`;

/** every video's life from the ads' runs, in ONE pass. An ad that never delivered is no part of its video's life (the same rule the judgement counts by). */
export function livesOf(runs: readonly AdRun[], pixelFactor: number | null): Record<string, Life> {
  const by = new Map<string, AdRun[]>();
  for (const r of runs) {
    const k = lifeKey(r.product, r.number, r.country);
    (by.get(k) ?? by.set(k, []).get(k)!).push(r);
  }
  const out: Record<string, Life> = {};
  for (const [k, rs] of by) {
    const mine = rs.filter((x) => x.livedHours !== null && x.livedHours !== undefined);
    const l = lifetimeOf(mine, pixelFactor);
    out[k] = { uses: mine.length, orders: l.orders, spendUsd: l.spendUsd };
  }
  return out;
}

/** the stored copy as it is read: a part that does not hold is «not counted», never zero */
export function parseLives(raw: unknown): StoredLives {
  if (!raw || typeof raw !== "object") return EMPTY_LIVES;
  const o = raw as Record<string, unknown>;
  const builtAt = typeof o.builtAt === "string" && !Number.isNaN(Date.parse(o.builtAt)) ? o.builtAt : null;
  const lives: Record<string, Life> = {};
  const src = o.lives && typeof o.lives === "object" ? (o.lives as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(src)) {
    if (!/^[A-Z0-9_]{1,40}\|\d{1,6}\|[A-Z]{2,3}$/.test(k) || !v || typeof v !== "object") continue;
    const l = v as Record<string, unknown>;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
    lives[k] = { uses: n(l.uses) ?? 0, orders: n(l.orders), spendUsd: n(l.spendUsd) };
  }
  return { builtAt, lives };
}

export const costOf = (l: Life | undefined): number | null => (l && l.orders !== null && l.spendUsd !== null && l.orders > 0 ? Math.round((l.spendUsd / l.orders) * 100) / 100 : null);

/** «16/12/2026» from the day in the file name (null when there is none): plain digits, the way the owner writes a date */
export function dayWords(day: string | null): string | null {
  const m = day ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** how many cards one screen draws, and the most one address may ask for (a card is a client component: the payload is only what is drawn) */
export const PAGE_SIZE = 40;
export const MAX_SHOWN = 200;
/** `?limit=` as it is read: a whole number between one page and the most; anything else is one page */
export function limitOf(raw: string | undefined): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.min(MAX_SHOWN, Math.max(PAGE_SIZE, n)) : PAGE_SIZE;
}
