/**
 * THE BANK TABLE «البنك» (owner request 13/12 18:18, D270) — pure. Per ACTIVE product per country (Syria, Jordan): what can go up (new + wronged once) · what is running now · what is done (won · failed · wronged twice).
 *
 * DISPLAY ONLY. The table, its verdicts and the «wronged» count are a reference for the owner and for Claude. No ad round, no ChangeSet, no replacement picker and no agent decision reads them as a decision:
 * a decision rests on the order system's confirmed orders. The pixel-based success below is the owner's own definition for THIS table, said as such. It is not a second truth, and it does not feed step 16's states.
 *
 * Where the facts come from (the caller reads them; nothing here reads a database, a sheet or a clock):
 *   - the sheet tab «بنك الفيديوهات» of each country: one row per video with a product, a number and a status word (the words are the owner's: `BankSettings.words`)
 *   - the ads manager's runs per video: an ad name carries `{PRODUCT}_V{nnn}`; a run is one ad, with its lifetime spend and the pixel's purchases
 *
 * The numbers that judge are the owner's settings, typed on the site, EMPTY until he types them, never written in the repository (G8): the wronged limit, the success limit, the pixel-to-real factor.
 * While one a row needs is empty the row says «—» and the table says which setting is empty. Nothing is judged on a guess, and a missing number is `null`, never zero.
 */

export const BANK_COUNTRIES = ["SY", "JO"] as const;
export type BankCountry = (typeof BANK_COUNTRIES)[number];
export const COUNTRY_AR: Record<BankCountry, string> = { SY: "سوريا", JO: "الأردن" };

/** technical bounds (not business numbers) */
export const MAX_ROWS_PER_SHEET = 5000;
export const MAX_WORDS = 12;
export const MAX_RANGES = 40;
export const MAX_PRODUCTS = 60;

/** Which sheet word means what. The words are the owner's own (empty until he types them): a video whose word is in none of the lists is «بلا حالة». */
export interface BankWords {
  /** a video that was never tried */
  fresh: string[];
  /** a video the sheet says is running */
  running: string[];
  /** a video the sheet says has finished its trial (the table then tells how it ended from the ads' numbers) */
  done: string[];
  /** words that mean «does not count» (rejected, deleted, archived…): a video with one is left out of every count, and said apart */
  ignore: string[];
}

export interface BankColumns {
  /** the header words of the sheet's columns. One may be several names, separated by a comma («الحالة، الحالة بالأردن»): the first that has a value in the row is read (the two countries' sheets name it differently). */
  number: string;
  product: string;
  status: string;
}

export interface BankSettings {
  /** the sheet of each country: an id (or `id!tab`) the owner typed; null = not typed */
  sheets: Record<BankCountry, string | null>;
  columns: BankColumns;
  words: BankWords;
  /** old archived videos left out: product code → ranges of numbers [from, to] */
  archived: Record<string, [number, number][]>;
  /** Meta spent under this (USD, a run's whole life) = the video was wronged. null = not typed */
  wrongedLimit: number | null;
  /** an ad that ran fewer hours than this = the video was wronged (the owner: «stopped before 72 hours»). Counted in whole days of Meta's daily numbers, so 72 = three days. null = not typed. Beside the dollar limit, never instead of it: either one makes a run wronged. */
  wrongedHours: number | null;
  /** cost per REAL order at or under this = succeeded; above = failed. null = not typed */
  successLimit: number | null;
  /** real orders = the pixel's purchases ÷ this. null = not typed */
  pixelFactor: number | null;
  /** a video wronged this many times never returns (the owner's rule). null = not typed */
  wrongedTimes: number | null;
}

export const DEFAULT_BANK: BankSettings = {
  sheets: { SY: null, JO: null },
  columns: { number: "الرقم", product: "المنتج", status: "الحالة" },
  words: { fresh: [], running: [], done: [], ignore: [] },
  archived: {},
  wrongedLimit: null,
  wrongedHours: null,
  successLimit: null,
  pixelFactor: null,
  wrongedTimes: null,
};

const num = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const words = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map((w) => text(w, 40)).filter(Boolean))].slice(0, MAX_WORDS) : []);
const PRODUCT = /^[A-Za-z0-9]{1,12}$/;
/** a column setting may list a few header names, so it is longer than one name */
const COLUMN_MAX = 60;

/** The setting as stored: every part checked, whatever is wrong falls back to «not typed». */
export function bankOf(raw: unknown): BankSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const sheets = (o.sheets && typeof o.sheets === "object" ? o.sheets : {}) as Record<string, unknown>;
  const cols = (o.columns && typeof o.columns === "object" ? o.columns : {}) as Record<string, unknown>;
  const w = (o.words && typeof o.words === "object" ? o.words : {}) as Record<string, unknown>;
  const archived: Record<string, [number, number][]> = {};
  if (o.archived && typeof o.archived === "object" && !Array.isArray(o.archived)) {
    for (const [code, ranges] of Object.entries(o.archived as Record<string, unknown>).slice(0, MAX_PRODUCTS)) {
      if (!PRODUCT.test(code) || !Array.isArray(ranges)) continue;
      const clean = ranges
        .map((r) => (Array.isArray(r) && r.length === 2 ? ([num(r[0], 0, 1_000_000), num(r[1], 0, 1_000_000)] as const) : null))
        .filter((r): r is readonly [number, number] => !!r && r[0] !== null && r[1] !== null && r[0] <= r[1])
        .slice(0, MAX_RANGES)
        .map((r) => [r[0], r[1]] as [number, number]);
      if (clean.length) archived[code.toUpperCase()] = clean;
    }
  }
  return {
    sheets: { SY: text(sheets.SY, 200) || null, JO: text(sheets.JO, 200) || null },
    columns: { number: text(cols.number, COLUMN_MAX) || DEFAULT_BANK.columns.number, product: text(cols.product, COLUMN_MAX) || DEFAULT_BANK.columns.product, status: text(cols.status, COLUMN_MAX) || DEFAULT_BANK.columns.status },
    words: { fresh: words(w.fresh), running: words(w.running), done: words(w.done), ignore: words(w.ignore) },
    archived,
    wrongedLimit: num(o.wrongedLimit, 0.01, 1_000_000),
    wrongedHours: num(o.wrongedHours, 1, 8760),
    successLimit: num(o.successLimit, 0.01, 1_000_000),
    pixelFactor: num(o.pixelFactor, 0.01, 1000),
    wrongedTimes: num(o.wrongedTimes, 1, 10) === null ? null : Math.trunc(num(o.wrongedTimes, 1, 10)!),
  };
}

/**
 * a sheet word, compared the way a person reads it: no case, no tashkeel, one alef, no spaces around, every kind of dash the same, and a closing bracket group left off
 * («شغّال بالأردن (3/12)» is «شغّال بالأردن»: the sheet writes a date there). ANY closing bracket group goes, not only a date (the owner's words carry none); a word that is only a bracket keeps it.
 */
export const wordKey = (s: string): string =>
  s
    .slice(0, 200) // a word and a cell are far shorter: the cut keeps the regexes below linear
    .normalize("NFKC")
    .replace(/(?<=\S)\s*[(（][^()（）]*[)）]\s*$/, "")
    .replace(/[‐‑‒–—―−-]+/g, " - ")
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ -$/, "") // «جديد - (3/12)» leaves a dash behind the bracket: it goes too
    .toLowerCase();

/** `SP_V012`, `V12`, `12` → 12; anything that carries no number → null */
export function videoNumber(raw: string): number | null {
  const m = /(?:^|[^0-9])v?\s*0*(\d{1,6})\s*$/i.exec(raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).trim());
  return m ? Number(m[1]) : null;
}

/** the product code in an ad name `{PRODUCT}_V{nnn}` (letters and digits before `_V`), upper case; null when the name does not carry one */
export function adVideo(name: string | null | undefined): { product: string; number: number } | null {
  const m = /(?:^|[^A-Za-z0-9])([A-Za-z][A-Za-z0-9]{0,11})_V0*(\d{1,6})(?![0-9])/i.exec(name ?? "");
  return m ? { product: m[1]!.toUpperCase(), number: Number(m[2]) } : null;
}

/** «JO» in the ad or campaign name = Jordan, otherwise Syria (the owner's rule). */
export function adCountry(adName: string | null | undefined, campaignName: string | null | undefined): BankCountry {
  return /(?:^|[^A-Za-z])JO(?![A-Za-z])/.test(`${adName ?? ""} ${campaignName ?? ""}`) ? "JO" : "SY";
}

export interface SheetVideo {
  country: BankCountry;
  product: string;
  number: number;
  /** the sheet's own status word, as typed */
  status: string;
  /** the code the product COLUMN says, when it is not the one the Meta name gave (the build falls back to it for a name whose family the site does not know) */
  alt?: string;
}

export interface AdRun {
  country: BankCountry;
  product: string;
  number: number;
  /** the ad is delivering now */
  active: boolean;
  /** the ad is really over (stopped, archived, deleted, rejected) · false = it only waits (campaign or set paused, in review, with an issue) · absent = «not active» means over */
  ended?: boolean;
  /** the ad's whole life, USD · null = the archive has none */
  spendUsd: number | null;
  /** the pixel's Purchase events over its whole life · null = none counted */
  purchases: number | null;
  /** how many hours the ad ran: whole days of Meta's daily numbers × 24 (first day to last day, both counted) · null = no daily numbers */
  livedHours?: number | null;
  /** when the run began (ms): the order of the runs of one video, so «the last finished run decides» is the same on every build; null = unknown */
  at?: number | null;
  /** D369: the bank row this run belongs to when the ad was joined through its CREATIVE (the Drive file of the video), not through a `V` number in its name */
  bankId?: string;
  /** the country was GUESSED by the owner's name rule («JO» in the name, else Syria) because the campaign and its account say no market: good enough to judge a run by, never to be written onto a video as its country */
  inferred?: boolean;
  /** the real orders the OMS attributed to this ad (confirmed or not, not fake, named by the ad id or the naming) · null = the OMS names no ad here, so nothing is known (never zero) */
  realOrders?: number | null;
  /** this run is a COPY of a name-joined run handed to a video with no number (it is counted once in the ad set's spend) */
  nameCopy?: boolean;
  /** the ad itself (its Meta id): one ad is one spend in its ad set whatever number of ways it was joined */
  adId?: string;
  /** the ad set the ad sits in (its Meta id): a video's share of its group's spend */
  adSetId?: string;
  /** the ad set and page this run sat in (only the runs joined through the creative carry them) */
  adset?: string | null;
  page?: string | null;
}

export type VideoState = "up" | "running" | "won" | "failed" | "wronged_twice" | "unknown";

export interface BankRow {
  country: BankCountry;
  product: string;
  /** can go up: new + wronged once */
  up: number;
  running: number;
  won: number;
  failed: number;
  wrongedTwice: number;
  /** videos the table could not place (no word, or its judgement needs a number the owner has not typed) */
  unknown: number;
}

export type BankMissing = "sheet" | "words" | "wrongedLimit" | "successLimit" | "pixelFactor" | "wrongedTimes";

export interface BankTable {
  rows: BankRow[];
  /** the settings the owner has not typed and some row needs (so a «—» always says why) */
  missing: BankMissing[];
  /** ads that carry a number but sit on no sheet row (or on no product) — counted, never guessed into a row */
  unplacedAds: number;
  /** sheet rows left out because they are archived */
  archived: number;
  /** sheet rows left out because their word is in the owner's «does not count» list (a video whose ads still deliver is counted as running) */
  ignored: number;
  /** sheet rows with no number or no product */
  skipped: number;
  /** which columns the settings let the table tell: a column the owner has not set up shows «—», never 0 */
  known: { up: boolean; running: boolean; won: boolean; failed: boolean; wrongedTwice: boolean };
}

export const inArchive = (s: BankSettings, product: string, n: number): boolean => (s.archived[product] ?? []).some(([a, b]) => n >= a && n <= b);

/** How one run ended, on the owner's three definitions. null = it cannot be told with the numbers typed so far. */
export function judgeRun(run: AdRun, s: BankSettings): "wronged" | "won" | "failed" | null {
  if (s.wrongedLimit === null && s.wrongedHours === null) return null; // nothing typed to call a run wronged by: «—», never a guess
  if (s.wrongedHours !== null) {
    if (run.livedHours === null || run.livedHours === undefined) return null;
    if (run.livedHours < s.wrongedHours) return "wronged";
  }
  if (run.spendUsd === null) return null;
  if (s.wrongedLimit !== null && run.spendUsd < s.wrongedLimit) return "wronged";
  if (s.successLimit === null || s.pixelFactor === null) return null;
  if (run.purchases === null) return null; // no purchases counted is not zero real orders
  const real = run.purchases / s.pixelFactor;
  if (real <= 0) return "failed"; // it passed the wronged limits and no real order came
  return run.spendUsd / real <= s.successLimit ? "won" : "failed";
}

/** the owner's four word lists, keyed ONCE per settings object (a build asks about thousands of videos: the lists are not normalised again for each) */
const listKeys = new WeakMap<BankSettings, Record<keyof BankWords, Set<string>>>();
function keysOf(s: BankSettings): Record<keyof BankWords, Set<string>> {
  let k = listKeys.get(s);
  if (!k) {
    const of = (l: string[]) => new Set(l.map(wordKey));
    k = { fresh: of(s.words.fresh), running: of(s.words.running), done: of(s.words.done), ignore: of(s.words.ignore) };
    listKeys.set(s, k);
  }
  return k;
}

/** the owner said this word does not count (rejected · deleted · archived…) */
export const isIgnoredWord = (sheetWord: string, s: BankSettings): boolean => {
  const k = wordKey(sheetWord);
  return k !== "" && keysOf(s).ignore.has(k);
};

/** What the table says about ONE video. */
export function videoState(sheetWord: string, runs: readonly AdRun[], s: BankSettings): VideoState {
  if (runs.some((r) => r.active)) return "running"; // the ads manager says it delivers now
  if (isIgnoredWord(sheetWord, s)) return "unknown"; // it does not count: never «can go up» from its old runs
  const k = wordKey(sheetWord);
  const lists = keysOf(s);
  if (lists.running.has(k)) return "running";
  const finished = runs.filter((r) => !r.active).map((r, i) => ({ r, i })).sort((a, b) => (a.r.at ?? -Infinity) - (b.r.at ?? -Infinity) || a.i - b.i).map((x) => x.r);
  const verdicts = finished.map((r) => judgeRun(r, s));
  if (verdicts.some((v) => v === null)) return "unknown"; // a finished run that cannot be judged with the numbers typed so far: not «up», not counted
  const wronged = verdicts.filter((v) => v === "wronged").length;
  if (wronged > 0 && s.wrongedTimes === null) return "unknown"; // how many times closes a video is the owner's number: not typed, not guessed
  if (s.wrongedTimes !== null && wronged >= s.wrongedTimes) return "wronged_twice"; // never returns
  if (lists.fresh.has(k)) return "up";
  if (lists.done.has(k)) {
    // the last finished run decides how it ended; a wronged one with room left can go up again
    const last = verdicts[verdicts.length - 1] ?? null;
    if (last === "wronged") return "up";
    if (last === "won" || last === "failed") return last;
    return "unknown";
  }
  return "unknown";
}

/** The whole table: one row per product per country of the sheets, the counts from the sheet's videos joined with the ads' runs by `product + number + country`. */
export function buildBankTable(sheet: readonly SheetVideo[], runs: readonly AdRun[], s: BankSettings, skipped = 0): BankTable {
  const missing = new Set<BankMissing>();
  if (!s.sheets.SY && !s.sheets.JO) missing.add("sheet");
  if (!s.words.fresh.length && !s.words.running.length && !s.words.done.length) missing.add("words");
  const byKey = new Map<string, AdRun[]>();
  for (const r of runs) {
    const k = `${r.country}|${r.product}|${r.number}`;
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }
  const rows = new Map<string, BankRow>();
  const seen = new Set<string>();
  let archived = 0;
  let ignored = 0;
  for (const v of sheet) {
    if (inArchive(s, v.product, v.number)) {
      archived++;
      continue;
    }
    const id = `${v.country}|${v.product}|${v.number}`;
    if (seen.has(id)) continue; // a number twice on a sheet counts once
    seen.add(id);
    const mine = byKey.get(id) ?? [];
    if (isIgnoredWord(v.status, s) && !mine.some((r) => r.active)) {
      ignored++;
      continue;
    }
    const rk = `${v.country}|${v.product}`;
    const row = rows.get(rk) ?? { country: v.country, product: v.product, up: 0, running: 0, won: 0, failed: 0, wrongedTwice: 0, unknown: 0 };
    rows.set(rk, row);
    const st = videoState(v.status, mine, s);
    if (st === "up") row.up++;
    else if (st === "running") row.running++;
    else if (st === "won") row.won++;
    else if (st === "failed") row.failed++;
    else if (st === "wronged_twice") row.wrongedTwice++;
    else {
      row.unknown++;
      // an unknown that is only waiting for a number the owner has not typed says which
      if (mine.some((r) => !r.active) || wordsSaysDone(v.status, s)) {
        if (s.wrongedLimit === null && s.wrongedHours === null) missing.add("wrongedLimit");
        else if (s.wrongedTimes === null) missing.add("wrongedTimes");
        else if (s.successLimit === null) missing.add("successLimit");
        else if (s.pixelFactor === null) missing.add("pixelFactor");
      }
    }
  }
  let unplacedAds = 0;
  for (const [k, list] of byKey) if (!seen.has(k) && !inArchive(s, list[0]!.product, list[0]!.number)) unplacedAds += list.length;
  return {
    rows: [...rows.values()].sort((a, b) => a.product.localeCompare(b.product) || a.country.localeCompare(b.country)),
    missing: [...missing],
    unplacedAds,
    archived,
    ignored,
    skipped,
    known: knownOf(s),
  };
}

/** What the settings let the table say, from the settings alone (not from the rows): an empty one never turns into a 0. */
export function knownOf(s: BankSettings): BankTable["known"] {
  const sheet = !!(s.sheets.SY || s.sheets.JO);
  const judge = (s.wrongedLimit !== null || s.wrongedHours !== null) && s.successLimit !== null && s.pixelFactor !== null;
  return {
    running: sheet,
    up: sheet && s.words.fresh.length > 0,
    won: sheet && s.words.done.length > 0 && judge,
    failed: sheet && s.words.done.length > 0 && judge,
    wrongedTwice: sheet && (s.wrongedLimit !== null || s.wrongedHours !== null) && s.wrongedTimes !== null,
  };
}

const wordsSaysDone = (word: string, s: BankSettings): boolean => keysOf(s).done.has(wordKey(word));

/** A row's «done» total: won + failed + wronged twice (the videos it could not place are counted apart, never inside it). */
export const doneOf = (r: BankRow): number => r.won + r.failed + r.wrongedTwice;

/** The sheet's rows as videos: a row with no number or no product code is left out and counted. Header words are the owner's (`columns`). */
export function sheetVideos(country: BankCountry, rows: readonly Record<string, string>[], cols: BankColumns, opts: { columnFirst?: boolean } = {}): { videos: SheetVideo[]; skipped: number } {
  const videos: SheetVideo[] = [];
  let skipped = 0;
  // a header is keyed once however many rows carry it, and a column setting is split once (a setting may name several headers, a comma between: the first one that has a value in the row is the one)
  const keyOf = new Map<string, string>();
  const key = (h: string): string => keyOf.get(h) ?? (keyOf.set(h, wordKey(h).replace(/[^\p{L}\p{N}]/gu, "")), keyOf.get(h)!);
  const wants = (header: string): string[] => header.split(/[،,]/).map(key).filter(Boolean);
  const numWants = wants(cols.number);
  const prodWants = wants(cols.product);
  const statWants = wants(cols.status);
  const pick = (row: Record<string, string>, want: readonly string[]): string => {
    const heads = Object.keys(row);
    for (const w of want) {
      const hit = heads.find((h) => row[h] !== "" && key(h) === w);
      if (hit) return row[hit]!;
    }
    return "";
  };
  for (const r of rows) {
    const numCell = pick(r, numWants);
    const n = videoNumber(numCell);
    const fromName = adVideo(numCell);
    // the product is the one the ad's name says (`KamaaEye_V183` → KAMAAEYE): it is the code every ad of that video carries, so the video and its ads meet. The product column is the fallback for a cell with no `_V` name.
    const column = pick(r, prodWants).trim();
    const product = ((opts.columnFirst ? column || fromName?.product : fromName?.product || column) || "").toUpperCase();
    if (n === null || !PRODUCT.test(product)) {
      skipped++;
      continue;
    }
    const alt = column.toUpperCase();
    videos.push({ country, product, number: fromName?.number ?? n, status: pick(r, statWants), ...(alt && alt !== product && PRODUCT.test(alt) ? { alt } : {}) });
  }
  return { videos, skipped };
}

// ───────────────────────────── the stored copy ─────────────────────────────

/**
 * What a screen reads: the table of the last good run, the hour it was built, and — when the last run failed — a sentence. A failed read keeps the last table and says it is old (never zero, never empty-as-if-true).
 * A screen reads this one row of the settings: no Google call, no per-video query on a page view (D197).
 */
export interface BankSnapshot {
  /** ISO of the last GOOD build; null = never built */
  builtAt: string | null;
  /** ISO of the last try, good or not */
  triedAt: string | null;
  /** the sentence of the last failed try; null when the last try was good */
  error: string | null;
  table: BankTable | null;
}

export const EMPTY_SNAPSHOT: BankSnapshot = { builtAt: null, triedAt: null, error: null, table: null };

const COUNT = /^(up|running|won|failed|wrongedTwice|unknown)$/;
export function snapshotOf(raw: unknown): BankSnapshot {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
  const t = o.table && typeof o.table === "object" ? (o.table as Record<string, unknown>) : null;
  const rows: BankRow[] = Array.isArray(t?.rows)
    ? (t!.rows as unknown[])
        .map((r) => (r && typeof r === "object" ? (r as Record<string, unknown>) : null))
        .filter((r): r is Record<string, unknown> => !!r && (r.country === "SY" || r.country === "JO") && typeof r.product === "string" && PRODUCT.test(r.product as string))
        .slice(0, MAX_PRODUCTS * 2)
        .map((r) => {
          const c = (k: string) => (COUNT.test(k) && typeof r[k] === "number" && Number.isFinite(r[k] as number) && (r[k] as number) >= 0 ? Math.trunc(r[k] as number) : 0);
          return { country: r.country as BankCountry, product: r.product as string, up: c("up"), running: c("running"), won: c("won"), failed: c("failed"), wrongedTwice: c("wrongedTwice"), unknown: c("unknown") };
        })
    : [];
  const missing = Array.isArray(t?.missing) ? (t!.missing as unknown[]).filter((m): m is BankMissing => ["sheet", "words", "wrongedLimit", "successLimit", "pixelFactor", "wrongedTimes"].includes(m as string)) : [];
  const knownRaw = t?.known && typeof t.known === "object" ? (t.known as Record<string, unknown>) : {};
  const kn = (k: string) => knownRaw[k] === true; // a copy without it shows «—» until the next build
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : 0);
  return {
    builtAt: iso(o.builtAt),
    triedAt: iso(o.triedAt),
    error: typeof o.error === "string" ? o.error.slice(0, 200) : null,
    table: t ? { rows, missing, unplacedAds: n(t.unplacedAds), archived: n(t.archived), ignored: n(t.ignored), skipped: n(t.skipped), known: { up: kn("up"), running: kn("running"), won: kn("won"), failed: kn("failed"), wrongedTwice: kn("wrongedTwice") } } : null,
  };
}

/** The next stored copy after one try: a good table replaces the old one; a failure keeps the old table and adds the sentence. */
export function afterTry(prev: BankSnapshot, outcome: { table: BankTable } | { error: string }, nowIso: string): BankSnapshot {
  return "table" in outcome ? { builtAt: nowIso, triedAt: nowIso, error: null, table: outcome.table } : { ...prev, triedAt: nowIso, error: outcome.error.slice(0, 200) };
}

/** Is the stored copy older than `hours` (or never built)? */
export const snapshotOld = (s: BankSnapshot, nowMs: number, hours: number): boolean => !s.builtAt || nowMs - Date.parse(s.builtAt) > hours * 3_600_000 || s.error !== null;

/** the empty setting names that stop a row, in words for the owner */
export const MISSING_AR: Record<BankMissing, string> = {
  sheet: "رابط شيت البنك (سوريا أو الأردن)",
  words: "كلمات الحالة بالشيت (جديد · شغّال · تم)",
  wrongedLimit: "حد «المظلوم» (دولار أو ساعات)",
  successLimit: "حد «النجاح»",
  pixelFactor: "معامل البكسل للطلب الحقيقي",
  wrongedTimes: "عدد مرات الظلم اللي بيسكّر الفيديو",
};

/** the table for a reader that is not the owner's screen (Claude): numbers only, product and country, never a sheet link */
export function tableForReader(s: BankSnapshot): { built_at: string | null; old: boolean; error: string | null; missing: BankMissing[]; ads_not_in_the_bank: number; bank_rows_left_out: number; archived_rows: number; ignored_rows: number; rows: { country: BankCountry; product: string; can_go_up: number | null; running: number | null; won: number | null; failed: number | null; wronged_twice: number | null; not_placed: number }[] } {
  const k = s.table?.known;
  const v = (on: boolean | undefined, n: number) => (on ? n : null); // a column the settings do not let the table tell is null, never 0
  return {
    built_at: s.builtAt,
    old: s.error !== null,
    error: s.error,
    missing: s.table?.missing ?? [],
    ads_not_in_the_bank: s.table?.unplacedAds ?? 0,
    bank_rows_left_out: s.table?.skipped ?? 0,
    archived_rows: s.table?.archived ?? 0,
    ignored_rows: s.table?.ignored ?? 0,
    rows: (s.table?.rows ?? []).map((r) => ({ country: r.country, product: r.product, can_go_up: v(k?.up, r.up), running: v(k?.running, r.running), won: v(k?.won, r.won), failed: v(k?.failed, r.failed), wronged_twice: v(k?.wrongedTwice, r.wrongedTwice), not_placed: r.unknown })),
  };
}
