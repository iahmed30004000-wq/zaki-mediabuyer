/**
 * «البنك» as ONE page (D338, the owner's drawing 16/12): the videos of the bank as cards — number, name, product, day, who made it, the status in colour, how many times it ran, its sales (the bank's own count: pixel purchases ÷ the factor the owner typed) and its whole-life cost
 * per order. Pure: the filters, the counts, the colours and the stored lifetime numbers. The page gathers (src/server/bank-page.ts) and draws (src/components/bank/).
 */
import type { AdRun } from "./bank-table";
import { lifetimeOf } from "./bank-success";
import { BANK_STATUS_AR, isBankStatus, type BankStatus } from "./bank-flow";
import { numberOf } from "./bank-states";
import { inRange, parseRange, type DateRange } from "./date-range";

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
  /** where it stands in the ads now (D347): running · stopped · never used; null = not known (an old row) */
  run: RunState | null;
  /** it was uploaded to Meta at least once */
  uploaded: boolean | null;
  /** the first line of its script (the hook), or null */
  hook: string | null;
  /** somebody asked for new hooks of it (an open or finished request) */
  hooksAsked: boolean;
  /** the ad set and the page of its latest ad, or null */
  adset: string | null;
  page: string | null;
  /** the day its first ad began (YYYY-MM-DD), or null */
  firstRunDay: string | null;
  /** its cost per order over the last seven days, oldest first; a day with no order is null (a gap, never a zero) */
  trend: (number | null)[];
  /** the cost rose three days in a row */
  tired: boolean;
}

/** where a video stands in the ads, in the owner's words (D347) */
export type RunState = "running" | "stopped" | "unused";
export const RUN_AR: Record<RunState, string> = { running: "شغّال", stopped: "متوقف", unused: "لسا ما انستعمل" };
export const RUN_STATES = ["running", "stopped", "unused"] as const;
export const isRunState = (v: unknown): v is RunState => typeof v === "string" && (RUN_STATES as readonly string[]).includes(v);

/** the state of one video: the bank flow says «running» (an ad of it delivers) or «new» (never used); anything else that has run is stopped. An old row (no flow status) is not guessed. */
export function runOf(status: BankStatus | null, uses: number | null, uploaded: boolean | null): RunState | null {
  if (status === "in_ad") return "running";
  if (status === "success" || status === "wronged" || status === "failed") return "stopped";
  // a new video with no count yet (no number in its name, or never counted) is not known to be unused: no light, no claim
  if (status === "new") return uses === null ? null : uses > 0 ? "stopped" : "unused";
  return uploaded === true ? "stopped" : null;
}

/** «tired»: the cost per order rose on each of the last three steps (so four days that have a number, the last four of the seven); a day with no number breaks it — nothing is guessed across a gap */
export function tiredOf(trend: readonly (number | null)[]): boolean {
  const last = trend.slice(-4);
  if (last.length < 4 || last.some((v) => v === null)) return false;
  return (last[1] as number) > (last[0] as number) && (last[2] as number) > (last[1] as number) && (last[3] as number) > (last[2] as number);
}

/** the first non-empty line of a script, cut at 140 characters, or null */
export function hookOf(script: string | null | undefined): string | null {
  const line = (script ?? "").split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0);
  return line ? (line.length > 140 ? `${line.slice(0, 140)}…` : line) : null;
}

/** the cost bands of the owner's words (16/12): under 3$ · 3 to 4$ · over 4$ */
export const COST_BANDS = ["lt3", "3to4", "gt4"] as const;
export type CostBand = (typeof COST_BANDS)[number];
export const COST_BAND_AR: Record<CostBand, string> = { lt3: "تحت 3$", "3to4": "من 3$ لـ4$", gt4: "فوق 4$" };
const BAND_EDGES = { low: 3, high: 4 } as const;

export const SORTS = ["cheapest", "sales", "newest", "spend"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_AR: Record<Sort, string> = { cheapest: "الأرخص", sales: "الأكثر مبيعات", newest: "الأجدد", spend: "الأكثر صرف" };

/** the ready filters of the owner's words: one press sets a few of the filters below (a preset is a name for them, not a second filter) */
export const PRESETS = ["success", "wronged", "unuploaded", "needHooks", "tired"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_AR: Record<Preset, string> = { success: "الناجحين", wronged: "مظلوم إله رجعة", unuploaded: "جديد ما انرفع", needHooks: "بده هوكات", tired: "تعبان" };
const isPreset = (v: unknown): v is Preset => typeof v === "string" && (PRESETS as readonly string[]).includes(v);

export interface Filters {
  country: string | "all";
  product: string | "all";
  status: BankStatus | "all";
  section: Section;
  /** search by the V number or the name */
  q: string;
  run: RunState | "all";
  /** uploaded to Meta at least once / never */
  up: "yes" | "no" | "all";
  page: string | "all";
  adset: string | "all";
  cost: CostBand | "all";
  salesFrom: number | null;
  salesTo: number | null;
  usesFrom: number | null;
  usesTo: number | null;
  hooks: "asked" | "none" | "all";
  range: DateRange;
  sort: Sort;
  preset: Preset | "all";
}
export const NO_FILTERS: Filters = { country: "all", product: "all", status: "all", section: "all", q: "", run: "all", up: "all", page: "all", adset: "all", cost: "all", salesFrom: null, salesTo: null, usesFrom: null, usesTo: null, hooks: "all", range: { from: null, to: null }, sort: "newest", preset: "all" };

const whole = (v: string | undefined): number | null => {
  if (v === undefined || v === "" || !/^\d{1,6}$/.test(v)) return null;
  return Number(v);
};
/** a page or ad-set name as it is typed in Meta (any printable text, only ever compared for equality) */
const word = (v: string | undefined): string | "all" => (v && v.length <= 120 && !/[\p{C}<>]/u.test(v) ? v : "all");

export interface FilterQuery {
  bcountry?: string;
  product?: string;
  status?: string;
  section?: string;
  q?: string;
  run?: string;
  up?: string;
  pg?: string;
  grp?: string;
  cost?: string;
  sfrom?: string;
  sto?: string;
  ufrom?: string;
  uto?: string;
  hk?: string;
  from?: string;
  to?: string;
  sort?: string;
  preset?: string;
}

/** an address can repeat a name (`?q=a&q=b`): only a single text is read, anything else is «not asked» */
const one = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

export function filtersOf(raw: FilterQuery): Filters {
  const q: FilterQuery = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, one(v)]));
  return {
    country: q.bcountry && /^[A-Za-z]{2}$/.test(q.bcountry) ? q.bcountry.toUpperCase() : "all",
    product: q.product && /^[A-Za-z0-9_]{1,40}$/.test(q.product) ? q.product : "all",
    status: isBankStatus(q.status) ? q.status : "all",
    section: isSection(q.section) ? q.section : "all",
    q: (q.q ?? "").trim().slice(0, 60),
    run: isRunState(q.run) ? q.run : "all",
    up: q.up === "yes" || q.up === "no" ? q.up : "all",
    page: word(q.pg),
    adset: word(q.grp),
    cost: (COST_BANDS as readonly string[]).includes(q.cost ?? "") ? (q.cost as CostBand) : "all",
    salesFrom: whole(q.sfrom),
    salesTo: whole(q.sto),
    usesFrom: whole(q.ufrom),
    usesTo: whole(q.uto),
    hooks: q.hk === "asked" || q.hk === "none" ? q.hk : "all",
    range: parseRange(q),
    sort: (SORTS as readonly string[]).includes(q.sort ?? "") ? (q.sort as Sort) : "newest",
    preset: isPreset(q.preset) ? q.preset : "all",
  };
}

/** how many of the «more filters» are on (the counter on the button): everything except the always-visible ones (search, product, calendar, sort — the country is the header's) and the ready filters */
export function moreCount(f: Filters): number {
  return [f.section !== "all", f.status !== "all", f.run !== "all", f.up !== "all", f.page !== "all", f.adset !== "all", f.cost !== "all", f.salesFrom !== null || f.salesTo !== null, f.usesFrom !== null || f.usesTo !== null, f.hooks !== "all"].filter(Boolean).length;
}

const inSection = (c: BankCard, s: Section) => s === "all" || c.maker === s;
const bandOf = (v: number | null): CostBand | null => (v === null ? null : v < BAND_EDGES.low ? "lt3" : v <= BAND_EDGES.high ? "3to4" : "gt4");
const between = (v: number | null, lo: number | null, hi: number | null) => (lo === null && hi === null ? true : v !== null && (lo === null || v >= lo) && (hi === null || v <= hi));

/** what each ready filter means, on a card */
const PRESET_TEST: Record<Preset, (c: BankCard) => boolean> = {
  success: (c) => c.status === "success",
  wronged: (c) => c.status === "wronged",
  unuploaded: (c) => c.uploaded === false,
  needHooks: (c) => !c.hooksAsked && (c.status === "wronged" || c.tired),
  tired: (c) => c.tired,
};

type Key = keyof Filters;
/** the cards that pass every filter EXCEPT the one named (so each chip's count says what pressing it would show) */
export function cardsFor(cards: readonly BankCard[], f: Filters, except?: Key, sorted = true): BankCard[] {
  const on = (k: Key) => except !== k;
  const q = f.q.toLowerCase();
  const out = cards.filter(
    (c) =>
      (!on("country") || f.country === "all" || c.country === f.country) &&
      (!on("product") || f.product === "all" || c.product === f.product) &&
      (!on("status") || f.status === "all" || c.status === f.status) &&
      (!on("section") || inSection(c, f.section)) &&
      (!on("q") || q === "" || (c.number ?? "").toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) &&
      (!on("run") || f.run === "all" || c.run === f.run) &&
      (!on("up") || f.up === "all" || c.uploaded === (f.up === "yes")) &&
      (!on("page") || f.page === "all" || c.page === f.page) &&
      (!on("adset") || f.adset === "all" || c.adset === f.adset) &&
      (!on("cost") || f.cost === "all" || bandOf(c.costPerOrder) === f.cost) &&
      (!on("salesFrom") || between(c.orders === null ? null : Math.round(c.orders), f.salesFrom, f.salesTo)) &&
      (!on("usesFrom") || between(c.uses, f.usesFrom, f.usesTo)) &&
      (!on("hooks") || f.hooks === "all" || (f.hooks === "asked") === c.hooksAsked) &&
      (!on("range") || inRange(c.day, f.range)) &&
      (!on("preset") || f.preset === "all" || PRESET_TEST[f.preset](c)),
  );
  return sorted ? sortCards(out, f.sort) : out;
}

/** a missing number sorts last, never as a zero */
const nul = (a: number | null, b: number | null, dir: 1 | -1) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : (a - b) * dir);
export function sortCards(cards: readonly BankCard[], sort: Sort): BankCard[] {
  const by: Record<Sort, (a: BankCard, b: BankCard) => number> = {
    newest: newestFirst,
    cheapest: (a, b) => nul(a.costPerOrder, b.costPerOrder, 1) || newestFirst(a, b),
    sales: (a, b) => nul(a.orders, b.orders, -1) || newestFirst(a, b),
    spend: (a, b) => nul(a.spendUsd, b.spendUsd, -1) || newestFirst(a, b),
  };
  return [...cards].sort(by[sort]);
}

export function countsOf(cards: readonly BankCard[], f: Filters) {
  const status: Record<string, number> = {};
  for (const c of cardsFor(cards, f, "status", false)) if (c.status) status[c.status] = (status[c.status] ?? 0) + 1;
  const section: Record<Section, number> = { all: 0, muse: 0, shabab: 0 };
  for (const c of cardsFor(cards, f, "section", false)) {
    section.all++;
    if (c.maker === "muse" || c.maker === "shabab") section[c.maker]++;
  }
  // the ready filters count what pressing them would show under the rest of the filters
  const preset = Object.fromEntries(PRESETS.map((p) => [p, cardsFor(cards, { ...f, preset: p }, undefined, false).length])) as Record<Preset, number>;
  return { status, section, preset };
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
/** a video joined through its creative (no `V` number) keeps its life under its own row id */
export const idKey = (bankId: string) => `id:${bankId}`;
export const lifeKey = (product: string, number: number, country: string) => `${product.toUpperCase()}|${number}|${country.toUpperCase()}`;

/** every video's life from the ads' runs, in ONE pass. An ad that never delivered is no part of its video's life (the same rule the judgement counts by). */
export function livesOf(runs: readonly AdRun[], pixelFactor: number | null): Record<string, Life> {
  const by = new Map<string, AdRun[]>();
  for (const r of runs) {
    const k = r.bankId ? idKey(r.bankId) : lifeKey(r.product, r.number, r.country);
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

export { dayWords } from "./date-range";

/** how many cards one screen draws, and the most one address may ask for (a card is a client component: the payload is only what is drawn) */
export const PAGE_SIZE = 40;
export const MAX_SHOWN = 200;
/** `?limit=` as it is read: a whole number between one page and the most; anything else is one page */
export function limitOf(raw: string | undefined): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) ? Math.min(MAX_SHOWN, Math.max(PAGE_SIZE, n)) : PAGE_SIZE;
}
