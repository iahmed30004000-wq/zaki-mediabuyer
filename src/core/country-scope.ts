/**
 * ONE COUNTRY AT A TIME (T11 · D178; D222 lets a task name two) — pure. «كل بلد بدي أنفصل فيه لحاله عشان ما تختلط علي»: the site shows one country (or «عام») at a time. A task, a rule or a goal belongs to ONE country, or to «عام» (all), or it is not placed yet
 * and waits in the list «بدها تحديد بلد» — it is never shown under a country by a guess, and never silently dropped.
 *
 *   placement   country X · general («عام», written `all`) · unset (nothing written, or two countries — an old task that says both is left as it is, not split)
 *   the choice  `?country=` in the address, else the last one (cookie `mb_country`), else Syria; «عام» is a choice too. The old `?market=` of the numbers is the same thing (a market code is a country code).
 *
 * Nothing here reads a database or a cookie: the callers give the values. It changes NO run-time behaviour: a rule of «all» still applies to every task whatever country is chosen (the choice only filters what is SHOWN).
 */

/** «عام»: the word the data uses (a task's `countries: ["all"]`, a rule's `all`) and the name the screens show. */
export const GENERAL = "all";
export const GENERAL_WORDS = "عام";
/** The country the site opens on the first time. */
export const DEFAULT_COUNTRY = "SY";
export const COUNTRY_COOKIE = "mb_country";
/** A year, in seconds. */
export const COUNTRY_COOKIE_AGE = 31_536_000;

const CODE = /^[A-Z]{2}$/;

/** `sy ` → `SY`; «all» (any case) → `all`; anything else is no choice (null). */
export function normalizeChoice(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  if (!t) return null;
  if (t.toLowerCase() === GENERAL) return GENERAL;
  const u = t.toUpperCase();
  return CODE.test(u) ? u : null;
}

export type Placement = { kind: "country"; key: string } | { kind: "countries"; keys: string[] } | { kind: "general" } | { kind: "unset"; why: "empty" | "many" };

/**
 * Where a task (its `countries` list) belongs: one country, «عام», several named countries (D222: «سوريا + الأردن» — the owner's decision for the tasks that run once for both: ads, shipping, the video bank), or nowhere yet
 * (nothing written, or «عام» mixed with a country — never guessed, never split). The keys of `countries` are sorted so the same two countries are always the same placement.
 */
export function placementOf(countries: readonly string[] | null | undefined): Placement {
  const list = [...new Set((countries ?? []).map(normalizeChoice).filter((c): c is string => c !== null))];
  if (!list.length) return { kind: "unset", why: "empty" };
  if (list.length > 1) return list.includes(GENERAL) ? { kind: "unset", why: "many" } : { kind: "countries", keys: list.sort() };
  return list[0] === GENERAL ? { kind: "general" } : { kind: "country", key: list[0]! };
}

/** The real countries a placement works in: one for a country, each for «سوريا + الأردن», none for «عام» (every country, none in particular) or not placed. */
export function countriesOfPlacement(p: Placement): string[] {
  return p.kind === "country" ? [p.key] : p.kind === "countries" ? p.keys : [];
}

/**
 * Where a rule (its scope) belongs: `all` is «عام», `country:XX` is that country, and a task key belongs where its task does (`task`: the placement of that task; none known = not placed).
 */
export function placementOfScope(scope: string, task?: Placement | null): Placement {
  if (scope === "all") return { kind: "general" };
  const m = /^country:([A-Z]{2})$/.exec(scope);
  if (m) return { kind: "country", key: m[1]! };
  return task ?? { kind: "unset", why: "empty" };
}

/** Does something placed here show under the chosen country? A country shows only its own, «عام» only what is written «عام»; what is not placed shows under none (it has its own list). */
export function showsIn(p: Placement, choice: string): boolean {
  if (p.kind === "unset") return false;
  if (p.kind === "general") return choice === GENERAL;
  return p.kind === "countries" ? p.keys.includes(choice) : choice === p.key;
}

export const needsCountry = (p: Placement): boolean => p.kind === "unset";

/**
 * Rows that belong to a TASK (an approval, a request, a run: they take their country from their task). A row with no task (a change to a campaign, a standing order) is not a task's and is not hidden by a country: it stays in `shown`.
 * A row whose task is not placed (nothing written, two countries, or no such task any more) is in `unplaced`, never shown under a country by a guess. A row placed elsewhere is in neither.
 */
export function splitByTask<T>(rows: readonly T[], taskOf: (r: T) => string | null | undefined, places: ReadonlyMap<string, Placement>, choice: string): { shown: T[]; unplaced: T[] } {
  const shown: T[] = [];
  const unplaced: T[] = [];
  for (const r of rows) {
    const key = taskOf(r);
    if (!key) {
      shown.push(r);
      continue;
    }
    const p = places.get(key) ?? ({ kind: "unset", why: "empty" } as const);
    if (needsCountry(p)) unplaced.push(r);
    else if (showsIn(p, choice)) shown.push(r);
  }
  return { shown, unplaced };
}

/** The rules that show under the choice: a rule's country is its scope's (`all` = «عام», `country:XX`), or its task's when the scope is a task key; a rule of a task that has no country is `unplaced` (it waits with its task). */
export function splitRulesByCountry<T extends { scope: string }>(rules: readonly T[], taskPlaces: ReadonlyMap<string, Placement>, choice: string): { shown: T[]; unplaced: T[] } {
  return splitByCountry(rules, (r) => placementOfScope(r.scope, taskPlaces.get(r.scope) ?? null), choice);
}

// ───────────── things that take their country from a MARKET (T11 · D182) ─────────────

/**
 * A product, a video, a campaign: they have no country of their own, they take their market's (a market IS a country, `markets.ts`). In the numbers family «عام» is every market (the approved reading of the switcher), a country is its own market,
 * and a thing whose market nobody knows is «unplaced» — never shown under a country by a guess and never dropped: it is counted and listed.
 */
export function marketShows(market: string | null | undefined, choice: string): "shown" | "unplaced" | "other" {
  if (choice === GENERAL) return "shown";
  const m = normalizeChoice(market ?? null);
  if (!m || m === GENERAL) return "unplaced";
  return m === choice ? "shown" : "other";
}

// ───────────── goals and counters (T11 · D181) ─────────────

/** What a goal's scope may be: «عام» (`all`), one country (`country:SY`), or one product / task (its key). */
export const GOAL_SCOPE_RE = /^(all|country:[A-Z]{2}|[a-z0-9-]{2,60})$/;
export const GOAL_SCOPE_SENTENCE = "النطاق: «عام» (all) أو منتج أو مهمة وحدة أو بلد واحد (country:SY). الهدف اللي بدو ينطبق ببلدين بينعمل هدفين، كل وحدة ببلدها";

/**
 * Where a goal belongs: its scope says («عام» / a country); a product's goal takes its product's market (the P11 market line); a task's goal takes its task's country. A key nobody knows, or a product with no market, is not placed.
 * `productMarkets` and `tasks` are keyed in lower case (the scope is).
 */
export function placementOfGoal(scope: string, ctx: { tasks?: ReadonlyMap<string, Placement>; productMarkets?: ReadonlyMap<string, string | null> } = {}): Placement {
  if (scope === GENERAL) return { kind: "general" };
  const m = /^country:([A-Z]{2})$/.exec(scope);
  if (m) return { kind: "country", key: m[1]! };
  const task = ctx.tasks?.get(scope);
  if (task) return task;
  const market = normalizeChoice(ctx.productMarkets?.get(scope.toLowerCase()) ?? null);
  return market && market !== GENERAL ? { kind: "country", key: market } : { kind: "unset", why: "empty" };
}

const samePlace = (a: Placement, b: Placement): boolean =>
  a.kind === b.kind && (a.kind === "country" ? b.kind === "country" && a.key === b.key : a.kind === "countries" ? b.kind === "countries" && a.keys.join() === b.keys.join() : true);

/**
 * A counter is ONE number a day for ONE key: two goals of different countries (or a country and «عام») cannot count the same key, or their countries would mix. Returns the sentence that refuses it, or null. A goal that is not placed
 * (an old one on a product with no market) never refuses and is never refused: the old data is not touched.
 */
export function counterClash(mine: Placement, others: readonly { counts: string; key: string; placement: Placement }[], counts: string, selfKey?: string): string | null {
  if (mine.kind === "unset") return null;
  const other = others.find((g) => g.counts === counts && g.key !== selfKey && g.placement.kind !== "unset" && !samePlace(g.placement, mine));
  return other ? `العدّاد «${counts}» عند هدف ببلد تاني — كل بلد إله عدّاد لحاله (مثلاً ${counts}-sy و${counts}-jo)، عشان ما تختلط الأرقام` : null;
}

/**
 * The red number beside «بانتظارك» (T11 · D185): what counts under the header's country — what has no task (a change to a campaign, a standing order), what is on a task with no country (never hidden), what is «عام» (counts under every country),
 * and what is placed in that very country. What is placed in another country does not. Under «عام» in the header everything counts (it is the total: nothing is hidden).
 */
export function countsInBadge(p: Placement | null | undefined, choice: string): boolean {
  if (!p || p.kind === "unset" || p.kind === "general" || choice === GENERAL) return true;
  return p.kind === "countries" ? p.keys.includes(choice) : p.key === choice;
}

/** The rows that show under the choice, and how many are waiting for a country (the strip on every filtered screen). */
export function splitByCountry<T>(rows: readonly T[], placementOfRow: (r: T) => Placement, choice: string): { shown: T[]; unplaced: T[] } {
  const shown: T[] = [];
  const unplaced: T[] = [];
  for (const r of rows) {
    const p = placementOfRow(r);
    if (needsCountry(p)) unplaced.push(r);
    else if (showsIn(p, choice)) shown.push(r);
  }
  return { shown, unplaced };
}

/**
 * The sentence that refuses «عام» written together with a country on one task (D222 — it replaces D179's «one country only»: a task may name two countries, «سوريا + الأردن», but «عام» is already every country, so it never mixes).
 * Null when it is one country, «عام», several countries, or nothing yet (an empty list is allowed: the thing waits in «بدها تحديد بلد»).
 */
export function singleCountryRefusal(countries: readonly string[] | null | undefined): string | null {
  const list = [...new Set((countries ?? []).map((c) => normalizeChoice(c) ?? c.trim()).filter(Boolean))];
  if (list.length <= 1 || !list.includes(GENERAL)) return null;
  return "«عام» بيعني كل البلدان — ما بينكتب مع بلد. اختار «عام» لحاله، أو بلد/بلدين (مثلاً سوريا + الأردن)";
}

export interface CountryOption {
  key: string;
  label: string;
}

/** The choices of the switcher: the active countries of the settings, then «عام». */
export function countryOptions(countries: readonly { key: string; nameAr: string; active: boolean }[]): CountryOption[] {
  return [...countries.filter((c) => c.active).map((c) => ({ key: c.key, label: c.nameAr })), { key: GENERAL, label: GENERAL_WORDS }];
}

/**
 * The country the site shows now: the address (`?country=`, or the old `?market=` of the numbers) beats the person's last choice kept on the server (D359), which beats the cookie of this device, which beats Syria. Only a choice the site offers counts (an active country, or «عام»);
 * a choice it does not offer is passed over to the next one — a stale cookie never leaves the screen on a country that is off.
 */
export function chooseCountry(input: { country?: string | null; market?: string | null; /** D359: the person's own last choice, kept on the server (it follows them to the phone and the app) */ saved?: string | null; cookie?: string | null }, options: readonly CountryOption[]): string {
  const offered = new Set(options.map((o) => o.key));
  for (const v of [input.country, input.market, input.saved, input.cookie]) {
    const c = normalizeChoice(v);
    if (c && offered.has(c)) return c;
  }
  if (offered.has(DEFAULT_COUNTRY)) return DEFAULT_COUNTRY;
  return options[0]?.key ?? GENERAL;
}

/** The market the numbers read for a choice: «عام» is every market (null), a country is its own market. */
export const marketOfChoice = (choice: string): string | null => (choice === GENERAL ? null : choice);

/** The word of a country on a screen: «عام» for the general, the Arabic name for a known country, the code for one the site has no name for. */
export const countryLabel = (key: string, options: readonly CountryOption[]): string => (key === GENERAL ? GENERAL_WORDS : (options.find((o) => o.key === key)?.label ?? key));

/** A screen's query with the chosen country kept on it (the old `market` is dropped: it is the same thing). */
export function withCountry(query: string, choice: string | null | undefined): string {
  const q = new URLSearchParams(query);
  q.delete("market");
  q.delete("country");
  if (choice) q.set("country", choice);
  return q.toString();
}
