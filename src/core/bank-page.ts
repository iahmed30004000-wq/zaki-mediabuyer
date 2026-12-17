/**
 * «البنك» as ONE page (D338, the owner's drawing 16/12): the videos of the bank as cards — number, name, product, day, who made it, the status in colour, how many times it ran, its sales (the bank's own count: pixel purchases ÷ the factor the owner typed) and its whole-life cost
 * per order. Pure: the filters, the counts, the colours and the stored lifetime numbers. The page gathers (src/server/bank-page.ts) and draws (src/components/bank/).
 */
import type { AdRun } from "./bank-table";
import { lifetimeOf } from "./bank-success";
import { BANK_STATUS_AR, isBankStatus, type BankStatus } from "./bank-flow";
import { badgeOf } from "./bank-link";
import { numberOf } from "./bank-states";
import { inRange, parseRange, type DateRange } from "./date-range";

/** who made the video: Muse's department, the lads' department (the tag in the file name), and the test videos. «كل الفيديوهات» is both together, not a third maker. */
export const MAKER_AR = { muse: "ميوز", shabab: "الشباب", test: "تيست" } as const;
export type Maker = keyof typeof MAKER_AR;
export const isMaker = (v: unknown): v is Maker => typeof v === "string" && v in MAKER_AR;

/** the three sections of the drawing: Muse · the lads · all of them */
export const SECTIONS = ["all", "muse", "shabab", "other"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_AR: Record<Section, string> = { all: "كل الفيديوهات", muse: "ميوز", shabab: "الشباب", other: "غيرهم" };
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
  /** D371: the live verdict from its ads (the cost against the owner's limits, or «مظلوم» by its share of the ad set) · null = nothing to judge by */
  live?: Verdict | null;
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

/** the cost bands are cut by the owner's two limits (`ads.results`: success under · fail over — his, on the rules page, never a number here): under the first · between · over the second */
export const COST_BANDS = ["low", "mid", "high"] as const;
export type CostBand = (typeof COST_BANDS)[number];
/** an address from before (the bands were named by their numbers) still says the same band */
const OLD_BAND: Record<string, CostBand> = { lt3: "low", "3to4": "mid", gt4: "high" };
/** the two limits as the page read them from the rules (null = not set: the bands judge nothing) */
export interface CostEdges {
  low: number | null;
  high: number | null;
}
const nf = (n: number) => String(Math.round(n * 100) / 100);
/** the words of the three bands with the owner's own numbers in them */
export const costBandWords = (e: CostEdges): Record<CostBand, string> => ({
  low: e.low === null ? "تحت حد الناجح" : `تحت ${nf(e.low)}$`,
  mid: e.low === null || e.high === null ? "بين الحدّين" : `من ${nf(e.low)}$ لـ${nf(e.high)}$`,
  high: e.high === null ? "فوق حد الفاشل" : `فوق ${nf(e.high)}$`,
});

export const SORTS = ["cheapest", "sales", "newest", "spend"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_AR: Record<Sort, string> = { cheapest: "الأرخص", sales: "الأكثر مبيعات", newest: "الأجدد", spend: "الأكثر صرف" };

/** the ready filters of the owner's words: one press sets a few of the filters below (a preset is a name for them, not a second filter) */
export const PRESETS = ["success", "wronged", "unuploaded", "needHooks", "tired"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_AR: Record<Preset, string> = { success: "الناجحين", wronged: "مظلوم إله رجعة", unuploaded: "جديد ما انرفع", needHooks: "بده هوكات", tired: "بده تجديد" };
const isPreset = (v: unknown): v is Preset => typeof v === "string" && (PRESETS as readonly string[]).includes(v);

/** the verdict row of the bar (D370): the bank's three verdicts and «لسا ما انحكم» (not judged yet: new or in an ad) */
export const VERDICTS = ["success", "even", "failed", "wronged", "pending"] as const;
export type Verdict = (typeof VERDICTS)[number];
export const VERDICT_AR: Record<Verdict, string> = { success: "ناجح", even: "متعادل", wronged: "مظلوم", failed: "فاشل", pending: "لسا ما انحكم" };
export const VERDICT_TONE: Record<Verdict, Tone> = { success: "ok", even: "plain", wronged: "warn", failed: "danger", pending: "plain" };
const isVerdict = (v: unknown): v is Verdict => typeof v === "string" && (VERDICTS as readonly string[]).includes(v);
/**
 * What the video is judged as. The bank flow's own verdict (a finished run, judged on the owner's numbers) is final; for a video not judged yet it is the LIVE one from its ads (D371): the cost of a real order against the owner's limits (`ads.results`:
 * ناجح under the first, فاشل over the second, متعادل between) and «مظلوم» when it took too small a share of its ad set's spend to be judged. No cost and no share = «لسا ما انحكم».
 */
export const verdictOf = (c: Pick<BankCard, "status"> & { live?: Verdict | null }): Verdict => (c.status === "success" || c.status === "wronged" || c.status === "failed" ? c.status : (c.live ?? "pending"));

/** the live verdict from a video's cost result and its share-of-group answer (pure): «مظلوم» first (it never got the spend to be judged), then the cost's result */
export const liveVerdictOf = (result: "success" | "even" | "fail" | null, unfair: boolean | null): Verdict | null => (unfair === true ? "wronged" : result === "success" ? "success" : result === "even" ? "even" : result === "fail" ? "failed" : null);
/** the state row of the bar: the one badge's key (src/core/bank-link.ts) */
export const BADGE_KEYS = ["running", "stopped", "uploaded_unused", "not_uploaded"] as const;
const isBadgeKey = (v: unknown): v is (typeof BADGE_KEYS)[number] => typeof v === "string" && (BADGE_KEYS as readonly string[]).includes(v);

export interface Filters {
  country: string | "all";
  product: string | "all";
  status: BankStatus | "all";
  /** D370: the verdict row of the bar (`vd`); `status` above stays for the old addresses */
  verdict: Verdict | "all";
  /** D370: the state row of the bar (`bd`): شغّال · موقوف · مرفوع وما انحط بإعلان · مش مرفوع */
  badge: (typeof BADGE_KEYS)[number] | "all";
  section: Section;
  /** search by the V number or the name */
  q: string;
  run: RunState | "all";
  /** uploaded to Meta at least once / never */
  up: "yes" | "no" | "all";
  page: string | "all";
  adset: string | "all";
  cost: CostBand | "all";
  /** the owner's two cost limits, set by the page after it read the rules (not from the address) */
  edges: CostEdges;
  salesFrom: number | null;
  salesTo: number | null;
  usesFrom: number | null;
  usesTo: number | null;
  hooks: "asked" | "none" | "all";
  range: DateRange;
  sort: Sort;
  preset: Preset | "all";
}
export const NO_FILTERS: Filters = { country: "all", product: "all", status: "all", verdict: "all", badge: "all", section: "all", q: "", run: "all", up: "all", page: "all", adset: "all", cost: "all", edges: { low: null, high: null }, salesFrom: null, salesTo: null, usesFrom: null, usesTo: null, hooks: "all", range: { from: null, to: null }, sort: "newest", preset: "all" };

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
  vd?: string;
  bd?: string;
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
  // an OLD address (`status=`, `run=`, `up=`, the ready filters) says the same thing as a button of the bar: it is read as that button, so what is on is always what the bar shows
  const oldVerdict: Verdict | "all" = q.status === "success" || q.status === "wronged" || q.status === "failed" ? q.status : q.status === "new" || q.status === "in_ad" ? "pending" : q.preset === "success" || q.preset === "wronged" ? q.preset : "all";
  const oldState: (typeof BADGE_KEYS)[number] | "all" = q.run === "running" ? "running" : q.run === "stopped" ? "stopped" : q.run === "unused" || q.up === "no" || q.preset === "unuploaded" ? "not_uploaded" : "all";
  return {
    country: q.bcountry && /^[A-Za-z]{2}$/.test(q.bcountry) ? q.bcountry.toUpperCase() : "all",
    product: q.product && /^[A-Za-z0-9_]{1,40}$/.test(q.product) ? q.product : "all",
    status: "all",
    verdict: isVerdict(q.vd) ? q.vd : oldVerdict,
    badge: isBadgeKey(q.bd) ? q.bd : oldState,
    section: isSection(q.section) ? q.section : "all",
    q: (q.q ?? "").trim().slice(0, 60),
    run: "all",
    up: q.up === "yes" ? q.up : "all",
    page: word(q.pg),
    adset: word(q.grp),
    cost: (COST_BANDS as readonly string[]).includes(q.cost ?? "") ? (q.cost as CostBand) : (OLD_BAND[q.cost ?? ""] ?? "all"),
    edges: { low: null, high: null },
    salesFrom: whole(q.sfrom),
    salesTo: whole(q.sto),
    usesFrom: whole(q.ufrom),
    usesTo: whole(q.uto),
    hooks: q.hk === "asked" || q.hk === "none" ? q.hk : "all",
    range: parseRange(q),
    sort: (SORTS as readonly string[]).includes(q.sort ?? "") ? (q.sort as Sort) : "newest",
    preset: isPreset(q.preset) && q.preset !== "success" && q.preset !== "wronged" && q.preset !== "unuploaded" ? q.preset : "all",
  };
}

/** how many of the «more filters» are on (the counter on the button): only what the bar does NOT show (the verdict, the state and the source are rows of the bar; the product, the days and the sort are its dropdowns — the country is the header's) */
export function moreCount(f: Filters): number {
  return [f.page !== "all", f.adset !== "all", f.cost !== "all", f.salesFrom !== null || f.salesTo !== null, f.usesFrom !== null || f.usesTo !== null, f.hooks !== "all"].filter(Boolean).length;
}

/** how many filters are on in all (the bar's «مسح الفلاتر (n)») */
export function activeCount(f: Filters): number {
  return moreCount(f) + [f.product !== "all", f.verdict !== "all", f.badge !== "all", f.section !== "all", f.status !== "all", f.run !== "all", f.up !== "all", f.preset !== "all", f.q !== "", f.range.from !== null || f.range.to !== null].filter(Boolean).length;
}

const inSection = (c: BankCard, s: Section) => s === "all" || (s === "other" ? c.maker !== "muse" && c.maker !== "shabab" : c.maker === s);
const bandOf = (v: number | null, e: CostEdges): CostBand | null => (v === null || e.low === null || e.high === null ? null : v < e.low ? "low" : v <= e.high ? "mid" : "high");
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
/** where the video stands in the ads, whatever its verdict (a running success is «running» here and a success in the verdict row): the state row of the bar */
export function stateOf(c: Pick<BankCard, "status" | "run" | "uploaded" | "uses">): (typeof BADGE_KEYS)[number] | null {
  if (c.run === "running" || c.status === "in_ad") return "running";
  if ((c.uses ?? 0) > 0 || c.run === "stopped") return "stopped";
  if (c.uploaded === true) return "uploaded_unused";
  if (c.uploaded === false || c.run === "unused") return "not_uploaded";
  return null;
}
const hasState = (c: BankCard, k: (typeof BADGE_KEYS)[number]) => stateOf(c) === k;
/** the cards that pass every filter EXCEPT the one named (so each chip's count says what pressing it would show) */
export function cardsFor(cards: readonly BankCard[], f: Filters, except?: Key, sorted = true): BankCard[] {
  const on = (k: Key) => except !== k;
  const q = f.q.toLowerCase();
  const out = cards.filter(
    (c) =>
      (!on("country") || f.country === "all" || c.country === f.country) &&
      (!on("product") || f.product === "all" || c.product === f.product) &&
      (!on("status") || f.status === "all" || c.status === f.status) &&
      (!on("verdict") || f.verdict === "all" || verdictOf(c) === f.verdict) &&
      (!on("badge") || f.badge === "all" || hasState(c, f.badge)) &&
      (!on("section") || inSection(c, f.section)) &&
      (!on("q") || q === "" || (c.number ?? "").toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) &&
      (!on("run") || f.run === "all" || c.run === f.run) &&
      (!on("up") || f.up === "all" || c.uploaded === (f.up === "yes")) &&
      (!on("page") || f.page === "all" || c.page === f.page) &&
      (!on("adset") || f.adset === "all" || c.adset === f.adset) &&
      (!on("cost") || f.cost === "all" || bandOf(c.costPerOrder, f.edges) === f.cost) &&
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

/** what each button of the bar would show if pressed, under every OTHER filter (a count of 0 fades its button) */
export function barCountsOf(cards: readonly BankCard[], f: Filters) {
  const verdict: Record<Verdict, number> = { success: 0, even: 0, wronged: 0, failed: 0, pending: 0 };
  for (const c of cardsFor(cards, f, "verdict", false)) verdict[verdictOf(c)]++;
  const badge: Record<(typeof BADGE_KEYS)[number], number> = { running: 0, stopped: 0, uploaded_unused: 0, not_uploaded: 0 };
  for (const c of cardsFor(cards, f, "badge", false)) {
    const k = stateOf(c);
    if (k) badge[k]++;
  }
  const section: Record<Section, number> = { all: 0, muse: 0, shabab: 0, other: 0 };
  for (const c of cardsFor(cards, f, "section", false)) {
    section.all++;
    section[c.maker === "muse" || c.maker === "shabab" ? c.maker : "other"]++;
  }
  return { verdict, badge, section };
}

export function countsOf(cards: readonly BankCard[], f: Filters) {
  const status: Record<string, number> = {};
  for (const c of cardsFor(cards, f, "status", false)) if (c.status) status[c.status] = (status[c.status] ?? 0) + 1;
  const section: Record<Section, number> = { all: 0, muse: 0, shabab: 0, other: 0 };
  for (const c of cardsFor(cards, f, "section", false)) {
    section.all++;
    section[c.maker === "muse" || c.maker === "shabab" ? c.maker : "other"]++;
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
  /** the share (%) of its ad set's spend the video took, in its latest ad set · null = not known */
  share?: number | null;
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
  // what each ad set spent in all (over the runs that delivered): the base of a video's share
  const setSpend = new Map<string, number | null>();
  const counted = new Set<string>();
  for (const r of runs) {
    if (!r.adSetId || r.nameCopy || r.livedHours === null || r.livedHours === undefined) continue;
    // one ad is one spend in its set, even when it was joined by its name AND by its creative, or by two bank rows of one file
    if (r.adId) {
      const k = `${r.adSetId}|${r.adId}`;
      if (counted.has(k)) continue;
      counted.add(k);
    }
    const cur = setSpend.get(r.adSetId);
    setSpend.set(r.adSetId, cur === null || r.spendUsd === null ? null : (cur ?? 0) + r.spendUsd);
  }
  const out: Record<string, Life> = {};
  for (const [k, rs] of by) {
    const mine = rs.filter((x) => x.livedHours !== null && x.livedHours !== undefined);
    const l = lifetimeOf(mine, pixelFactor);
    // the share in its LATEST ad set: the video's spend there over the whole ad set's (never over a total that has a missing number)
    const latest = [...mine].filter((x) => x.adSetId).sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
    let share: number | null = null;
    if (latest?.adSetId) {
      const total = setSpend.get(latest.adSetId) ?? null;
      const spent = mine.filter((x) => x.adSetId === latest.adSetId).reduce<number | null>((t, x) => (t === null || x.spendUsd === null ? null : t + x.spendUsd), 0);
      share = total !== null && total > 0 && spent !== null ? Math.round((spent / total) * 1000) / 10 : null;
    }
    out[k] = { uses: mine.length, orders: l.orders, spendUsd: l.spendUsd, share };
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
    // a number-joined video keeps its life under PRODUCT|number|COUNTRY, one joined through its creative or its name under `id:<its row id>`
    if (!(/^[A-Z0-9_]{1,40}\|\d{1,6}\|[A-Z]{2,3}$/.test(k) || /^id:[A-Za-z0-9_-]{8,40}$/.test(k)) || !v || typeof v !== "object") continue;
    const l = v as Record<string, unknown>;
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
    lives[k] = { uses: n(l.uses) ?? 0, orders: n(l.orders), spendUsd: n(l.spendUsd), ...(n(l.share) !== null && (l.share as number) <= 100 ? { share: n(l.share) } : {}) };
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
