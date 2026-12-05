/**
 * «ملف ونتيجة الشيت» (D222) — pure. Where a task writes its result in the Google sheets: which FILE (شغل سوريا · شغل الأردن · شغل عام) and which TAB of it. A task of two countries («سوريا + الأردن») has one entry for each country.
 * The site does not write to the sheets (Muse does): this field only says where, so the person who works the task and the one who checks it find the same place. D221's guard asks for it on a task that writes its result to a sheet.
 * Nothing here reads a database or touches a sheet.
 */
import { z } from "zod";
import { GENERAL, GENERAL_WORDS, countriesOfPlacement, placementOf } from "./country-scope";

/** the three files — the key is what is saved, the words are what the screens say */
export const SHEET_FILES = ["SY", "JO", "general"] as const;
export type SheetFile = (typeof SHEET_FILES)[number];
export const SHEET_FILE_WORDS: Record<SheetFile, string> = { SY: "شغل سوريا", JO: "شغل الأردن", general: "شغل عام" };
export const MAX_SHEET_TARGETS = 12;

export const SheetTargetSchema = z
  .object({
    /** the country this entry is for: a country code, or `all` for a «عام» task */
    country: z.string().trim().regex(/^([A-Za-z]{2}|all)$/i, "country: رمز بلد (SY · JO) أو all").transform((c) => (c.toLowerCase() === GENERAL ? GENERAL : c.toUpperCase())),
    file: z.enum(SHEET_FILES),
    /** the tab (the sheet's page) the result goes to, as it is written in the file */
    tab: z.string().trim().min(1).max(80),
  })
  .strict();
export type SheetTarget = z.infer<typeof SheetTargetSchema>;
export const SheetTargetsSchema = z.array(SheetTargetSchema).max(MAX_SHEET_TARGETS);

/** What is saved (a JSON column) → the entries that parse; anything that does not is left out (never a guess). */
export function sheetTargetsOf(raw: unknown): SheetTarget[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    const p = SheetTargetSchema.safeParse(r);
    return p.success ? [p.data] : [];
  });
}

/** The same two countries are the same entries, whatever the order they were sent in (so «did it change?» is honest). */
export const normalizeTargets = (t: readonly SheetTarget[]): SheetTarget[] => [...t].sort((a, b) => `${a.country}/${a.file}/${a.tab}`.localeCompare(`${b.country}/${b.file}/${b.tab}`));

const COUNTRY_WORDS: Record<string, string> = { SY: "سوريا", JO: "الأردن", [GENERAL]: GENERAL_WORDS };
const wordOf = (c: string): string => COUNTRY_WORDS[c] ?? c;

/** The countries that each need an entry: the task's own (one, or each of two), `all` for «عام»; none for a task not placed yet (it needs one entry at least). */
export function targetCountriesOf(countries: readonly string[] | null | undefined): string[] {
  const p = placementOf(countries);
  return p.kind === "general" ? [GENERAL] : countriesOfPlacement(p);
}

/** «🇸🇾 شغل سوريا ← تيمو» — one entry in the owner's words. */
export const targetWords = (t: SheetTarget): string => `${SHEET_FILE_WORDS[t.file]} ← ${t.tab}`;

/** What a task that writes to a sheet still lacks: a phrase for the guard, or null when every country of the task has its file and tab. */
export function sheetTargetGap(countries: readonly string[] | null | undefined, targets: unknown): string | null {
  const list = sheetTargetsOf(targets);
  const need = targetCountriesOf(countries);
  if (!need.length) return list.length ? null : "ملف ونتيجة الشيت";
  const lacking = need.filter((c) => !list.some((t) => t.country === c));
  if (!lacking.length) return null;
  return need.length === 1 ? "ملف ونتيجة الشيت" : `ملف ونتيجة الشيت (${lacking.map(wordOf).join(" و")})`;
}

/**
 * The sentence that refuses entries that do not fit the task: an entry for a country the task does not work in, or the same entry twice. Null when they fit; a task not placed yet takes any.
 */
export function sheetTargetsRefusal(countries: readonly string[] | null | undefined, targets: readonly SheetTarget[]): string | null {
  const need = targetCountriesOf(countries);
  for (const t of targets) {
    if (need.length && !need.includes(t.country)) return `ملف الشيت لـ«${wordOf(t.country)}» وهاي المهمة مش شغالة فيه — بلدان المهمة: ${need.map(wordOf).join(" + ")}`;
  }
  const seen = new Set<string>();
  for (const t of targets) {
    const k = `${t.country}/${t.file}/${t.tab}`;
    if (seen.has(k)) return `المدخل «${targetWords(t)}» مكرّر`;
    seen.add(k);
  }
  return null;
}

/** The file a country writes to by default: its own, «عام» in the general one (any other country has none of its own: the general). */
export const defaultFileOf = (country: string): SheetFile => (country === "SY" ? "SY" : country === "JO" ? "JO" : "general");

/** One tab on each line of a box → the entries of one country (empty lines and repeats out). */
export function targetsFromLines(country: string, file: SheetFile, text: string): SheetTarget[] {
  const tabs = [...new Set(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))];
  return tabs.map((tab) => ({ country, file, tab }));
}

/** The words of a country on the sheet's box. */
export const targetCountryWord = wordOf;
