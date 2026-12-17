/**
 * THE BANK'S FLOW (B1 · owner's order 16/12 02:20) — pure. The life of a video in the bank and who goes up next. Nothing here reads a database, a clock or a sheet, and no number of the business is written here:
 * the slots of each product and country, the share that goes up first, the room for «wronged» videos and how many times a video may be wronged all come from the owner's settings (`bank.flow`), per country and per season.
 *
 *   new ──▶ in_ad ──▶ success            (a video that earned it; its scenario is studied)
 *                 ├─▶ wronged ──▶ in_ad  (a second chance, only when the new ones ran out)
 *                 └─▶ failed             (final)
 *   a wronged video that comes back and fails again is failed for good (`maxWrongedTimes`, the owner's «مرة تانية»).
 *
 * New goes up first, always. A wronged video is pulled only when no new one is left at all, only up to the room the owner gave it, and the moment a new one arrives the pull from wronged stops.
 * Display and planning only: this decides nothing on Meta and writes nothing. The verdict of a video comes from its ads' numbers (step 16, `video-bank.ts`); here is only what to do with the verdict.
 */

export const BANK_STATUSES = ["new", "in_ad", "success", "wronged", "failed"] as const;
export type BankStatus = (typeof BANK_STATUSES)[number];
export const BANK_STATUS_AR: Record<BankStatus, string> = { new: "جديد", in_ad: "بالإعلان", success: "ناجح", wronged: "مظلوم", failed: "فاشل" };
export const isBankStatus = (v: unknown): v is BankStatus => typeof v === "string" && (BANK_STATUSES as readonly string[]).includes(v);

/** what a video's ads said about it when they finished (the verdict of step 16 reduced to the three ends) */
export type Outcome = "success" | "wronged" | "failed";

export interface BankItem {
  id: string;
  product: string;
  country: string;
  status: BankStatus;
  /** how many times it was wronged before */
  wrongedTimes: number;
  /** when it entered the bank: the oldest of the same status goes first (ISO) */
  addedAt: string;
}

/** The owner's numbers for the bank (his defaults below, each editable per country and season). A number he never typed and gave no default for is empty = nothing is planned on it. */
export interface FlowSettings {
  /** country → product → how many slots the bank has */
  slots: Record<string, Record<string, number>>;
  /** the part of the slots that goes up first (0..1); null = not typed */
  firstWaveShare: number | null;
  /** how many wronged videos the bank keeps for a second chance; null = not typed (none is pulled) */
  wrongedSlots: number | null;
  /** how many times a video may be wronged before it fails for good; the owner's rule is «once» */
  maxWrongedTimes: number;
  /** a video is a success only when it made at least this many real orders over its run (the owner's «أكتر من 200 مبيعة»); null = not typed (no such condition) */
  successMinSales: number | null;
}

export const MAX_SLOTS = 100_000;
/** The owner's own starting numbers (his word 16/12: «كلو قابل للتعديل لكن هذا الديفولت»): half of the bank goes up first and a wronged video gets one more chance. The slots and the room for wronged videos he has not given a single number for, so they start empty. */
export const DEFAULT_FLOW: FlowSettings = { slots: {}, firstWaveShare: 0.5, wrongedSlots: null, maxWrongedTimes: 1, successMinSales: null };

/** A season changes some numbers between two days of the year (MM-DD, both ends included, may wrap over the new year). The later start wins. */
export interface Season {
  name: string;
  from: string;
  to: string;
  slots?: Record<string, Record<string, number>>;
  firstWaveShare?: number | null;
  wrongedSlots?: number | null;
  maxWrongedTimes?: number;
  successMinSales?: number | null;
  /** the same three numbers for one country only (they win over this season's own for that country) */
  countries?: Record<string, Scalars>;
}

/** the numbers that are not a table: each may be set for the whole bank, for one country, in a season, or for one country in a season */
export interface Scalars {
  firstWaveShare?: number | null;
  wrongedSlots?: number | null;
  maxWrongedTimes?: number;
  successMinSales?: number | null;
}

export interface BankFlow {
  base: FlowSettings;
  /** the base numbers for one country only (they win over the base for that country) */
  countries: Record<string, Scalars>;
  seasons: Season[];
}

const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** a real calendar day of a year that may be a leap year (02-29 allowed, 02-30 and 04-31 not) */
export const validMd = (v: string): boolean => MD.test(v) && Number(v.slice(3, 5)) <= DAYS_IN[Number(v.slice(0, 2)) - 1]!;
const isCount = (v: unknown, max = MAX_SLOTS): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const isShare = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
export const CODE = /^[A-Za-z0-9_]{1,40}$/;
export const MAX_COUNTRIES = 50;
export const MAX_PRODUCTS_PER_COUNTRY = 500;

/** the slots typed for a product here: the caller's codes are upper-cased and only own entries count (a word like «constructor» is nothing) */
function slotOf(slots: Record<string, Record<string, number>>, country: string, product: string): number | null {
  const c = country.toUpperCase();
  const p = product.toUpperCase();
  if (!Object.hasOwn(slots, c) || !Object.hasOwn(slots[c]!, p)) return null;
  const n = slots[c]![p];
  return typeof n === "number" ? n : null;
}

/** country → product → count, keeping only valid entries (an unreadable one is dropped, never guessed). */
function slotsOf(raw: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!isPlain(raw)) return out;
  const seen = new Set<string>();
  for (const [country, per] of Object.entries(raw).filter(([k, v]) => /^[A-Za-z]{2}$/.test(k) && isPlain(v)).slice(0, MAX_COUNTRIES)) {
    if (!isPlain(per)) continue;
    const c = country.toUpperCase();
    if (seen.has(c)) continue; // «sy» and «SY» are one country: the first wins, never the later by accident
    if (!Object.entries(per).some(([k, n]) => CODE.test(k) && isCount(n))) continue;
    seen.add(c);
    const products = new Set<string>();
    for (const [product, n] of Object.entries(per).filter(([k, v]) => CODE.test(k) && isCount(v)).slice(0, MAX_PRODUCTS_PER_COUNTRY)) {
      const code = product.toUpperCase();
      if (products.has(code)) continue;
      products.add(code);
      (out[c] ??= {})[code] = n as number;
    }
  }
  return out;
}

/** the three numbers read from a saved object: a value that does not hold is LEFT OUT (never turned into «not typed»); only an explicit null is a null */
function scalarsOf(raw: unknown): Scalars {
  const out: Scalars = {};
  if (!isPlain(raw)) return out;
  if (raw.firstWaveShare === null || isShare(raw.firstWaveShare)) out.firstWaveShare = raw.firstWaveShare;
  if (raw.wrongedSlots === null || isCount(raw.wrongedSlots)) out.wrongedSlots = raw.wrongedSlots;
  if (isCount(raw.maxWrongedTimes, 20)) out.maxWrongedTimes = raw.maxWrongedTimes;
  if (raw.successMinSales === null || isCount(raw.successMinSales)) out.successMinSales = raw.successMinSales;
  return out;
}

function countriesOf(raw: unknown): Record<string, Scalars> {
  const out: Record<string, Scalars> = {};
  if (!isPlain(raw)) return out;
  for (const [country, v] of Object.entries(raw).slice(0, MAX_COUNTRIES)) {
    const c = country.toUpperCase();
    if (!/^[A-Za-z]{2}$/.test(country) || Object.hasOwn(out, c)) continue;
    out[c] = scalarsOf(v);
  }
  return out;
}

/** The saved flow, read safely: whatever does not hold is left out, a bad value falls back to the owner's default, and only an explicit null means «not typed». */
export function parseFlow(raw: unknown): BankFlow {
  if (!isPlain(raw)) return { base: DEFAULT_FLOW, countries: {}, seasons: [] };
  const sc = scalarsOf(raw);
  const base: FlowSettings = {
    slots: slotsOf(raw.slots),
    firstWaveShare: sc.firstWaveShare === undefined ? DEFAULT_FLOW.firstWaveShare : sc.firstWaveShare,
    wrongedSlots: sc.wrongedSlots === undefined ? DEFAULT_FLOW.wrongedSlots : sc.wrongedSlots,
    maxWrongedTimes: sc.maxWrongedTimes ?? DEFAULT_FLOW.maxWrongedTimes,
    successMinSales: sc.successMinSales === undefined ? DEFAULT_FLOW.successMinSales : sc.successMinSales,
  };
  const seasons: Season[] = [];
  if (Array.isArray(raw.seasons)) {
    for (const s of raw.seasons.slice(0, 24)) {
      if (!isPlain(s) || typeof s.name !== "string" || !s.name.trim() || s.name.length > 60 || typeof s.from !== "string" || typeof s.to !== "string" || !validMd(s.from) || !validMd(s.to)) continue;
      const season: Season = { name: s.name.trim(), from: s.from, to: s.to, ...scalarsOf(s) };
      if (s.slots !== undefined) season.slots = slotsOf(s.slots);
      if (s.countries !== undefined) season.countries = countriesOf(s.countries);
      seasons.push(season);
    }
  }
  return { base, countries: countriesOf(raw.countries), seasons };
}

/** a position inside the year, enough to tell how many days ago a season started */
export const ord = (md: string): number => Number(md.slice(0, 2)) * 31 + Number(md.slice(3, 5));
/** days (in this scale) since the season's start, wrapping the new year: the season that started latest has the smallest */
export const sinceStart = (s: Pick<Season, "from" | "to">, md: string): number => (ord(md) - ord(s.from) + 12 * 31 + 31) % (12 * 31 + 31);
export const inSeason = (s: Pick<Season, "from" | "to">, md: string): boolean => (s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to);

/**
 * The numbers in force on a day (YYYY-MM-DD) for a country (omit it for the whole bank): the base, then the base's own numbers for that country, then each active season (the one that started latest last, so it has the last word),
 * each with its own numbers for that country over them. A season's slots replace only the products it names. A day that is not a real day gives the base.
 */
export function flowAt(flow: BankFlow, day: string, country?: string): FlowSettings {
  const md = /^\d{4}-(\d{2}-\d{2})$/.exec(day)?.[1];
  const c = country?.toUpperCase();
  const own = (m: Record<string, Scalars> | undefined): Scalars => (c && m && Object.hasOwn(m, c) ? m[c]! : {});
  const lay = (f: FlowSettings, sc: Scalars): FlowSettings => ({
    ...f,
    ...(sc.firstWaveShare !== undefined ? { firstWaveShare: sc.firstWaveShare } : {}),
    ...(sc.wrongedSlots !== undefined ? { wrongedSlots: sc.wrongedSlots } : {}),
    ...(sc.maxWrongedTimes !== undefined ? { maxWrongedTimes: sc.maxWrongedTimes } : {}),
    ...(sc.successMinSales !== undefined ? { successMinSales: sc.successMinSales } : {}),
  });
  let out = lay({ ...flow.base, slots: { ...flow.base.slots } }, own(flow.countries));
  if (!md || !validMd(md)) return out;
  const active = flow.seasons.filter((s) => inSeason(s, md)).sort((a, b) => sinceStart(b, md) - sinceStart(a, md));
  for (const s of active) {
    if (s.slots) for (const [k, per] of Object.entries(s.slots)) out.slots[k] = { ...(out.slots[k] ?? {}), ...per };
    out = lay(lay(out, s), own(s.countries));
  }
  return out;
}

/** The legal moves of a video. Success and failed are the ends; a new video cannot jump to an end without its ads. */
const MOVES: Record<BankStatus, readonly BankStatus[]> = {
  new: ["in_ad"],
  in_ad: ["success", "wronged", "failed"],
  wronged: ["in_ad"],
  success: [],
  failed: [],
};
export const canMove = (from: BankStatus, to: BankStatus): boolean => MOVES[from].includes(to);

export interface Settled {
  status: BankStatus;
  wrongedTimes: number;
}

/**
 * What a video becomes when its ads end with an outcome. A wronged outcome after the allowed number of times is a failure for good («المظلوم اللي بيفشل مرة تانية فاشل نهائياً»).
 * Only a video that is in an ad can end; anything else stays as it is (the caller gets the same status back, so a wrong call changes nothing).
 */
export function settle(item: Pick<BankItem, "status" | "wrongedTimes">, outcome: Outcome, flow: Pick<FlowSettings, "maxWrongedTimes">): Settled {
  if (item.status !== "in_ad") return { status: item.status, wrongedTimes: item.wrongedTimes };
  if (outcome === "success") return { status: "success", wrongedTimes: item.wrongedTimes };
  if (outcome === "failed") return { status: "failed", wrongedTimes: item.wrongedTimes };
  // a limit that is not a whole number is not a second chance: the video fails for good (never an endless loop of chances)
  if (!Number.isSafeInteger(flow.maxWrongedTimes) || item.wrongedTimes >= flow.maxWrongedTimes) return { status: "failed", wrongedTimes: item.wrongedTimes };
  return { status: "wronged", wrongedTimes: item.wrongedTimes + 1 };
}

const byAge = (a: BankItem, b: BankItem) => (a.addedAt < b.addedAt ? -1 : a.addedAt > b.addedAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export interface Pull {
  /** the videos to put on ads, in the order they go */
  ids: string[];
  fromNew: number;
  fromWronged: number;
  /** why the wronged were or were not touched, in words for the screen */
  note: string;
}

/**
 * Who goes up next for one product in one country, at most `want`. New first (oldest first). Wronged only when there is not a single new video left in the bank, and only up to the room the owner gave them (the oldest first);
 * the moment a new one arrives the pull from wronged stops (the next call sees it). With the room not typed, no wronged video is ever pulled.
 */
export function pullNext(items: readonly BankItem[], flow: Pick<FlowSettings, "wrongedSlots">, product: string, country: string, want: number): Pull {
  const n = Number.isSafeInteger(want) && want > 0 ? Math.min(want, MAX_SLOTS) : 0;
  const wantP = product.toUpperCase();
  const wantC = country.toUpperCase();
  const mine = items.filter((i) => i.product.toUpperCase() === wantP && i.country.toUpperCase() === wantC);
  const fresh = mine.filter((i) => i.status === "new").sort(byAge);
  const picked = fresh.slice(0, n).map((i) => i.id);
  if (fresh.length > 0) return { ids: picked, fromNew: picked.length, fromWronged: 0, note: "في جديد: ما بنسحب من المظلوم" };
  if (n === 0) return { ids: [], fromNew: 0, fromWronged: 0, note: "ما في عدد مطلوب" };
  if (flow.wrongedSlots === null) return { ids: [], fromNew: 0, fromWronged: 0, note: "ما في جديد، وعدد المظلوم بالإعدادات فاضي: ما بنسحب منو" };
  // the room is how many wronged videos may be in use at once: the ones already back in an ad use it up
  const used = mine.filter((i) => i.status === "in_ad" && i.wrongedTimes > 0).length;
  const room = Math.max(0, flow.wrongedSlots - used);
  const take = mine.filter((i) => i.status === "wronged").sort(byAge).slice(0, Math.min(room, n)).map((i) => i.id);
  const note = take.length ? "الجديد خلص: بنسحب من المظلوم مؤقتاً" : room === 0 && mine.some((i) => i.status === "wronged") ? "المظلوم موجود بس المكان المخصّص إلو مليان" : "ما في جديد ولا مظلوم";
  return { ids: take, fromNew: 0, fromWronged: take.length, note };
}

export interface Progress {
  product: string;
  country: string;
  /** the slots the owner gave this product here; null = not typed */
  slots: number | null;
  /** videos that live in the bank now: new + in an ad + wronged (a success has graduated, a failure is out) */
  filled: number;
  /** how many more the makers must bring to fill it; null when no slots */
  missing: number | null;
  /** 0..1 for the bar; null when no slots */
  ratio: number | null;
  counts: Record<BankStatus, number>;
}

/** The bar of one product in one country, from the numbers in force (`flowAt`). */
export function progressOf(items: readonly BankItem[], flow: Pick<FlowSettings, "slots">, product: string, country: string): Progress {
  const counts = { new: 0, in_ad: 0, success: 0, wronged: 0, failed: 0 } as Record<BankStatus, number>;
  const wantP = product.toUpperCase();
  const wantC = country.toUpperCase();
  for (const i of items) if (isBankStatus(i.status) && i.product.toUpperCase() === wantP && i.country.toUpperCase() === wantC) counts[i.status] += 1;
  const filled = counts.new + counts.in_ad + counts.wronged;
  const slots = slotOf(flow.slots, country, product);
  return { product, country, slots, filled, missing: slots === null ? null : Math.max(0, slots - filled), ratio: slots === null || slots === 0 ? null : Math.min(1, filled / slots), counts };
}

/**
 * «النص الأول»: how many videos should go up first for a product here, and how many more to put up now. null when the slots or the share are not typed (nothing goes up by itself on a guess).
 */
export function firstWave(items: readonly BankItem[], flow: Pick<FlowSettings, "slots" | "firstWaveShare">, product: string, country: string): { target: number; toLaunch: number } | null {
  const slots = slotOf(flow.slots, country, product);
  if (slots === null || flow.firstWaveShare === null || !Number.isFinite(flow.firstWaveShare)) return null;
  // rounded to 6 places first so a share like 29% of 100 is 29, not 28 (floating point)
  const target = Math.floor(Math.round(slots * flow.firstWaveShare * 1e6) / 1e6);
  const mine = items.filter((i) => i.product.toUpperCase() === product.toUpperCase() && i.country.toUpperCase() === country.toUpperCase());
  const inAd = mine.filter((i) => i.status === "in_ad").length;
  const fresh = mine.filter((i) => i.status === "new").length;
  // a standing target, not a one-time wave: what ends frees room, and it can never ask for more than the bank has new
  return { target, toLaunch: Math.max(0, Math.min(target - inAd, fresh)) };
}

/** What a count-by-state read of the bank gives: how many videos of one product in one country are in one state. */
export interface StateCount {
  product: string;
  country: string;
  status: string;
  n: number;
}

/** The bars from counts (a database that counts for us: no video is read). A pair with slots but no count is included. Same answer as `progressAll` over the same videos. */
export function progressFromCounts(groups: readonly StateCount[], flow: Pick<FlowSettings, "slots">): Progress[] {
  const counts = new Map<string, { product: string; country: string; c: Record<BankStatus, number> }>();
  const entry = (country: string, product: string) => {
    const k = `${country}|${product}`;
    let e = counts.get(k);
    if (!e) counts.set(k, (e = { product, country, c: { new: 0, in_ad: 0, success: 0, wronged: 0, failed: 0 } }));
    return e;
  };
  for (const g of groups) if (isBankStatus(g.status) && Number.isSafeInteger(g.n) && g.n > 0) entry(g.country.toUpperCase(), g.product.toUpperCase()).c[g.status] += g.n;
  for (const [country, per] of Object.entries(flow.slots)) for (const product of Object.keys(per)) entry(country.toUpperCase(), product.toUpperCase());
  return [...counts.values()].sort((a, b) => (a.country + a.product < b.country + b.product ? -1 : 1)).map((e) => {
    const filled = e.c.new + e.c.in_ad + e.c.wronged;
    const slots = slotOf(flow.slots, e.country, e.product);
    return { product: e.product, country: e.country, slots, filled, missing: slots === null ? null : Math.max(0, slots - filled), ratio: slots === null || slots === 0 ? null : Math.min(1, filled / slots), counts: e.c };
  });
}

/** The bars of every product and country in ONE pass over the items (a screen calls this once, not once per pair). A pair with slots but no item is included. */
export function progressAll(items: readonly BankItem[], flow: Pick<FlowSettings, "slots">): Progress[] {
  return progressFromCounts(items.map((i) => ({ product: i.product, country: i.country, status: i.status, n: 1 })), flow);
}
