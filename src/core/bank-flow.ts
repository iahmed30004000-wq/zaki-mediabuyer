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

/** The owner's numbers for the bank. Everything empty = nothing is planned and nothing is shown as a target. */
export interface FlowSettings {
  /** country → product → how many slots the bank has */
  slots: Record<string, Record<string, number>>;
  /** the part of the slots that goes up first (0..1); null = not typed */
  firstWaveShare: number | null;
  /** how many wronged videos the bank keeps for a second chance; null = not typed (none is pulled) */
  wrongedSlots: number | null;
  /** how many times a video may be wronged before it fails for good; the owner's rule is «once» */
  maxWrongedTimes: number;
}

export const MAX_SLOTS = 100_000;
export const DEFAULT_FLOW: FlowSettings = { slots: {}, firstWaveShare: null, wrongedSlots: null, maxWrongedTimes: 1 };

/** A season changes some numbers between two days of the year (MM-DD, both ends included, may wrap over the new year). The later start wins. */
export interface Season {
  name: string;
  from: string;
  to: string;
  slots?: Record<string, Record<string, number>>;
  firstWaveShare?: number | null;
  wrongedSlots?: number | null;
}

export interface BankFlow {
  base: FlowSettings;
  seasons: Season[];
}

const MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isCount = (v: unknown, max = MAX_SLOTS): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max;
const isShare = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const CODE = /^[A-Za-z0-9_]{1,40}$/;

/** country → product → count, keeping only valid entries (an unreadable one is dropped, never guessed). */
function slotsOf(raw: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (!isPlain(raw)) return out;
  for (const [country, per] of Object.entries(raw)) {
    if (!/^[A-Za-z]{2}$/.test(country) || !isPlain(per)) continue;
    const c = country.toUpperCase();
    for (const [product, n] of Object.entries(per)) if (CODE.test(product) && isCount(n)) (out[c] ??= {})[product.toUpperCase()] = n;
  }
  return out;
}

/** The saved flow, read safely: whatever does not hold is left out, so a bad save can only mean «not typed». */
export function parseFlow(raw: unknown): BankFlow {
  if (!isPlain(raw)) return { base: DEFAULT_FLOW, seasons: [] };
  const base: FlowSettings = {
    slots: slotsOf(raw.slots),
    firstWaveShare: isShare(raw.firstWaveShare) ? raw.firstWaveShare : null,
    wrongedSlots: isCount(raw.wrongedSlots) ? raw.wrongedSlots : null,
    maxWrongedTimes: isCount(raw.maxWrongedTimes, 20) ? raw.maxWrongedTimes : DEFAULT_FLOW.maxWrongedTimes,
  };
  const seasons: Season[] = [];
  if (Array.isArray(raw.seasons)) {
    for (const s of raw.seasons.slice(0, 24)) {
      if (!isPlain(s) || typeof s.name !== "string" || !s.name.trim() || s.name.length > 60 || typeof s.from !== "string" || typeof s.to !== "string" || !MD.test(s.from) || !MD.test(s.to)) continue;
      const season: Season = { name: s.name.trim(), from: s.from, to: s.to };
      if (s.slots !== undefined) season.slots = slotsOf(s.slots);
      if (s.firstWaveShare !== undefined) season.firstWaveShare = isShare(s.firstWaveShare) ? s.firstWaveShare : null;
      if (s.wrongedSlots !== undefined) season.wrongedSlots = isCount(s.wrongedSlots) ? s.wrongedSlots : null;
      seasons.push(season);
    }
  }
  return { base, seasons };
}

const inSeason = (s: Season, md: string): boolean => (s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to);

/** The numbers in force on a day (YYYY-MM-DD): the base, with the season that starts latest laid over it. A season's slots replace only the products it names. */
export function flowAt(flow: BankFlow, day: string): FlowSettings {
  const md = /^\d{4}-(\d{2}-\d{2})$/.exec(day)?.[1];
  if (!md) return flow.base;
  const active = flow.seasons.filter((s) => inSeason(s, md)).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  let out: FlowSettings = { ...flow.base, slots: { ...flow.base.slots } };
  for (const s of active) {
    if (s.slots) for (const [c, per] of Object.entries(s.slots)) out.slots[c] = { ...(out.slots[c] ?? {}), ...per };
    if (s.firstWaveShare !== undefined) out = { ...out, firstWaveShare: s.firstWaveShare };
    if (s.wrongedSlots !== undefined) out = { ...out, wrongedSlots: s.wrongedSlots };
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
  if (item.wrongedTimes >= flow.maxWrongedTimes) return { status: "failed", wrongedTimes: item.wrongedTimes };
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
  const mine = items.filter((i) => i.product === product && i.country === country);
  const fresh = mine.filter((i) => i.status === "new").sort(byAge);
  const picked = fresh.slice(0, n).map((i) => i.id);
  if (fresh.length > 0) return { ids: picked, fromNew: picked.length, fromWronged: 0, note: "في جديد: ما بنسحب من المظلوم" };
  if (n === 0) return { ids: [], fromNew: 0, fromWronged: 0, note: "ما في عدد مطلوب" };
  if (flow.wrongedSlots === null) return { ids: [], fromNew: 0, fromWronged: 0, note: "ما في جديد، وعدد المظلوم بالإعدادات فاضي: ما بنسحب منو" };
  const wronged = mine.filter((i) => i.status === "wronged").sort(byAge).slice(0, flow.wrongedSlots);
  const take = wronged.slice(0, n).map((i) => i.id);
  return { ids: take, fromNew: 0, fromWronged: take.length, note: take.length ? "الجديد خلص: بنسحب من المظلوم مؤقتاً" : "ما في جديد ولا مظلوم" };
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
  for (const i of items) if (i.product === product && i.country === country) counts[i.status] += 1;
  const filled = counts.new + counts.in_ad + counts.wronged;
  const raw = flow.slots[country]?.[product];
  const slots = typeof raw === "number" ? raw : null;
  return { product, country, slots, filled, missing: slots === null ? null : Math.max(0, slots - filled), ratio: slots === null || slots === 0 ? null : Math.min(1, filled / slots), counts };
}

/**
 * «النص الأول»: how many videos should go up first for a product here, and how many more to put up now. null when the slots or the share are not typed (nothing goes up by itself on a guess).
 */
export function firstWave(items: readonly BankItem[], flow: Pick<FlowSettings, "slots" | "firstWaveShare">, product: string, country: string): { target: number; toLaunch: number } | null {
  const slots = flow.slots[country]?.[product];
  if (typeof slots !== "number" || flow.firstWaveShare === null) return null;
  const target = Math.floor(slots * flow.firstWaveShare);
  const inAd = items.filter((i) => i.product === product && i.country === country && i.status === "in_ad").length;
  return { target, toLaunch: Math.max(0, target - inAd) };
}
