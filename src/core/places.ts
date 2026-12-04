/**
 * COUNTRIES AND STORES («البلدان والمتاجر», T10 · D173) — pure. The site is built so more countries can be added: a country is a row (a code, its Arabic name, its currency, on/off), a store belongs to a country (with the id the orders
 * system knows it by and its currency), and a Facebook page is linked to a store. The defaults are the markets of the campaign names (`MARKETS`, src/core/naming.ts): Syria and Jordan on, the rest off.
 *
 * Nothing here touches the campaign numbers or the translation of a market: `MARKETS` stays the default seed, and a country the owner adds is data, not code. No store id, name or key is written in the repo.
 */
import { z } from "zod";
import { GENERAL, GENERAL_WORDS, singleCountryRefusal } from "./country-scope";
import { MARKET_CURRENCY, normalizeCurrency } from "./currency";
import { MARKETS, MARKET_AR } from "./naming";

export interface CountryRow {
  key: string;
  nameAr: string;
  currency: string;
  active: boolean;
  sortOrder: number;
}

export interface StoreRow {
  key: string;
  name: string;
  countryKey: string;
  currency: string;
  omsStoreId: string | null;
  active: boolean;
}

/** A page as the places screen needs it: its Meta id (the key a task uses), its name and the store it is linked to. */
export interface PageRow {
  metaId: string;
  name: string;
  code: string | null;
  storeKey: string | null;
}

/** The markets the site starts with: what the migration writes, and what a database without rows still shows. */
export const DEFAULT_COUNTRIES: readonly CountryRow[] = MARKETS.map((k, i) => ({ key: k, nameAr: MARKET_AR[k], currency: MARKET_CURRENCY[k], active: k === "SY" || k === "JO", sortOrder: i }));

export const COUNTRY_KEY_RE = /^[A-Z]{2}$/;
export const STORE_KEY_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const MAX_PLACES_PER_TASK = 12;

const currencyField = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const c = normalizeCurrency(v);
    if (!c) ctx.addIssue({ code: "custom", message: "العملة ثلاث حروف إنجليزي مثل JOD" });
    return c ?? v;
  });

export const CountryInput = z
  .object({
    key: z.string().trim().toUpperCase().regex(COUNTRY_KEY_RE, "رمز البلد حرفين إنجليزي مثل JO"),
    nameAr: z.string().trim().min(1, "اسم البلد ناقص").max(40),
    currency: currencyField,
    active: z.boolean().optional(),
  })
  .strict();
export type CountryInputT = z.infer<typeof CountryInput>;

export const CountryPatch = z
  .object({ nameAr: z.string().trim().min(1).max(40).optional(), currency: currencyField.optional(), active: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "ما في شي ينعدّل");

export const StoreInput = z
  .object({
    key: z.string().trim().toLowerCase().regex(STORE_KEY_RE, "مفتاح المتجر حروف إنجليزي صغيرة وأرقام وشرطة (حرفين على الأقل)"),
    name: z.string().trim().min(1, "اسم المتجر ناقص").max(60),
    countryKey: z.string().trim().toUpperCase().regex(COUNTRY_KEY_RE, "اختار البلد"),
    currency: currencyField.optional(),
    omsStoreId: z.string().trim().max(60).nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();
export type StoreInputT = z.infer<typeof StoreInput>;

export const StorePatch = z
  .object({ name: z.string().trim().min(1).max(60).optional(), countryKey: z.string().trim().toUpperCase().regex(COUNTRY_KEY_RE).optional(), currency: currencyField.optional(), omsStoreId: z.string().trim().max(60).nullable().optional(), active: z.boolean().optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "ما في شي ينعدّل");

/** The rows of the table with the defaults under them: a default market that has no row yet is shown as its default (a row, once written, always wins). Sorted by the owner's order. */
export function mergeCountries(rows: readonly CountryRow[]): CountryRow[] {
  const have = new Set(rows.map((r) => r.key));
  const all = [...rows, ...DEFAULT_COUNTRIES.filter((d) => !have.has(d.key))];
  return all.sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
}

/** What is wrong with a store that is about to be written, in one sentence; null when it is sound. A store lives in a country that exists (it may be switched off: the owner may prepare a store before the country opens). */
export function storeRefusal(s: Pick<StoreRow, "countryKey">, countries: readonly CountryRow[]): string | null {
  return countries.some((c) => c.key === s.countryKey) ? null : `البلد «${s.countryKey}» مش مضاف — ضيفه من الإعدادات ← متقدّم ← البلدان والمتاجر`;
}

/** The currency a store takes when the owner does not write one: its country's. */
export const storeCurrency = (s: { currency?: string | null; countryKey: string }, countries: readonly CountryRow[]): string | null => s.currency || countries.find((c) => c.key === s.countryKey)?.currency || null;

/** The name of a country as the owner knows it («سوريا»); a code the site does not know is written as it came. */
export const countryName = (key: string, countries: readonly CountryRow[]): string => (key === GENERAL ? GENERAL_WORDS : (countries.find((c) => c.key === key)?.nameAr ?? key));

/** «سوريا · متجر الاسم»: what a badge says. Nothing is written for a task that names neither (the badge is not shown). */
export function placeWords(p: { countries?: readonly string[] | null; storeKey?: string | null }, book: { countries: readonly CountryRow[]; stores: readonly StoreRow[] }): string | null {
  const cs = (p.countries ?? []).map((k) => countryName(k, book.countries));
  const st = p.storeKey ? (book.stores.find((s) => s.key === p.storeKey)?.name ?? p.storeKey) : null;
  const parts = [cs.length ? cs.join(" + ") : null, st].filter((x): x is string => !!x);
  return parts.length ? parts.join(" · ") : null;
}

export interface PlacesBook {
  countries: readonly CountryRow[];
  stores: readonly StoreRow[];
  pages: readonly Pick<PageRow, "metaId" | "name" | "storeKey">[];
}

export interface PlacesIn {
  countries?: readonly string[];
  storeKey?: string | null;
  pageKeys?: readonly string[];
}

export type PlaceField = "countries" | "store" | "pages";

export interface PlacesCheck {
  /** each refusal as a sentence the owner understands */
  problems: string[];
  /** the same refusals, each with the field it belongs to (so a push can refuse that field alone) */
  issues: { field: PlaceField; text: string; /** the other field this one is about (a store that is not in the task's countries is also about the countries) */ also?: PlaceField }[];
  /** the cleaned lists (duplicates out, countries upper-cased) */
  countries: string[] | undefined;
  storeKey: string | null | undefined;
  pageKeys: string[] | undefined;
}

/**
 * Checks the country, the store and the pages a task names against the book. An unknown country, store or page is refused with the sentence that says where to add it; a store of a different country than the task's
 * countries is refused (the task would say two things at once); a page of another store than the task's is refused. An empty list is allowed (the task is for no country in particular).
 */
export function checkPlaces(input: PlacesIn, book: PlacesBook): PlacesCheck {
  const issues: PlacesCheck["issues"] = [];
  const problem = (field: PlaceField, text: string, also?: PlaceField) => void issues.push({ field, text, ...(also ? { also } : {}) });
  // T11 · D179: «عام» is written `all` (any case); a task or a rule belongs to ONE country or to «عام», never two
  const countries = input.countries ? [...new Set(input.countries.map((c) => c.trim().toUpperCase()).filter(Boolean).map((c) => (c === "ALL" ? GENERAL : c)))] : undefined;
  const pageKeys = input.pageKeys ? [...new Set(input.pageKeys.map((p) => p.trim()).filter(Boolean))] : undefined;
  const storeKey = input.storeKey === undefined ? undefined : input.storeKey === null || input.storeKey.trim() === "" ? null : input.storeKey.trim().toLowerCase();
  if (countries && countries.length > MAX_PLACES_PER_TASK) problem("countries", `البلدان كتيرة (الحد ${MAX_PLACES_PER_TASK})`);
  if (pageKeys && pageKeys.length > MAX_PLACES_PER_TASK * 3) problem("pages", `الصفحات كتيرة (الحد ${MAX_PLACES_PER_TASK * 3})`);
  const oneOnly = singleCountryRefusal(countries);
  if (oneOnly) problem("countries", oneOnly);
  for (const c of countries ?? []) {
    if (c === GENERAL) continue;
    if (!COUNTRY_KEY_RE.test(c)) problem("countries", `رمز البلد «${c}» لازم حرفين إنجليزي مثل JO`);
    else if (!book.countries.some((x) => x.key === c)) problem("countries", `ناقص: البلد «${c}» — ضيفه من الإعدادات ← متقدّم ← البلدان والمتاجر`);
  }
  const store = storeKey ? book.stores.find((s) => s.key === storeKey) : undefined;
  if (storeKey && !store) problem("store", `ناقص: المتجر «${storeKey}» — ضيفه من الإعدادات ← متقدّم ← البلدان والمتاجر`);
  if (store && countries?.length && !countries.includes(GENERAL) && !countries.includes(store.countryKey)) problem("store", `المتجر «${store.name}» من بلد «${countryName(store.countryKey, book.countries)}» وهاد مش بين بلدان المهمة`, "countries");
  for (const p of pageKeys ?? []) {
    const page = book.pages.find((x) => x.metaId === p);
    if (!page) problem("pages", `ناقص: الصفحة «${p}» مش موجودة — بتنضاف من ربط ميتا أو من الإعدادات ← المنتجات`);
    else if (store && page.storeKey && page.storeKey !== store.key) problem("pages", `الصفحة «${page.name}» مربوطة بمتجر تاني مش «${store.name}»`, "store");
  }
  return { problems: issues.map((i) => i.text), issues, countries, storeKey, pageKeys };
}

/**
 * The «country» entries of the rules screen's scope picker: one for every active country and for every country a rule already names (even a switched-off or unknown one). The words say «كل مهام سوريا»; a country that a rule names
 * and no task works under says so («ما تنطبق على أي مهمة»), so a rule that would be skipped is never hidden.
 */
export function countryScopeJobs(countries: readonly CountryRow[], rules: readonly { scope: string; enabled: boolean }[], tasks: readonly { countries?: readonly string[] | null }[]): { key: string; name: string }[] {
  const named = new Set(rules.flatMap((r) => (/^country:[A-Z]{2}$/.test(r.scope) ? [r.scope.slice(8)] : [])));
  const codes = [...new Set([...countries.filter((c) => c.active).map((c) => c.key), ...named])];
  return codes.map((code) => {
    const none = !tasks.some((t) => (t.countries ?? []).includes(code));
    return { key: `country:${code}`, name: `كل مهام ${countryName(code, countries)}${named.has(code) && none ? " — ما تنطبق على أي مهمة" : ""}` };
  });
}

/**
 * The field of a save that an issue refuses: the issue's own field when it was sent, else the other field it is about when that was sent, else none (what is already saved is not refused again). When both were sent, the issue's own field is the one.
 */
export function refusedField(issue: PlacesCheck["issues"][number], sent: Readonly<Record<PlaceField, boolean>>): PlaceField | null {
  return sent[issue.field] ? issue.field : issue.also && sent[issue.also] ? issue.also : null;
}
