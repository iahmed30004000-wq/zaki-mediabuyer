/**
 * «ملف ونتيجة الشيت» (D222) — pure. Where a task writes its result in the Google sheets: which FILE (شغل سوريا · شغل الأردن · شغل عام) and which TAB of it. A task of two countries («سوريا + الأردن») has one entry for each country.
 * The site does not write to the sheets (Muse does): this field only says where, so the person who works the task and the one who checks it find the same place. D221's guard asks for it on a task that writes its result to a sheet.
 * Nothing here reads a database or touches a sheet.
 */
import { z } from "zod";
import { GENERAL, GENERAL_WORDS, countriesOfPlacement, placementOf } from "./country-scope";

/** the three files — the key is what is saved, the words are what the screens say */
export const SHEET_FILES = ["SY", "JO", "general"] as const;
/** a file's key: the three built-in ones, or one the owner added (`f` + letters and digits) */
export type SheetFile = string;
export const SHEET_FILE_WORDS: Record<string, string> = { SY: "شغل سوريا", JO: "شغل الأردن", general: "شغل عام" };
/** the shape of a key (what is saved on a task): the built-in three or `f…` — whether it is still in the owner's list is checked where it is saved */
export const SHEET_FILE_KEY = /^(SY|JO|general|f[a-z0-9]{3,12})$/;
export const MAX_SHEET_TARGETS = 12;

export const SheetTargetSchema = z
  .object({
    /** the country this entry is for: a country code, or `all` for a «عام» task */
    country: z.string().trim().regex(/^([A-Za-z]{2}|all)$/i, "country: رمز بلد (SY · JO) أو all").transform((c) => (c.toLowerCase() === GENERAL ? GENERAL : c.toUpperCase())),
    file: z.string().regex(SHEET_FILE_KEY, "file: مفتاح ملف شيت غير صحيح"),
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
export const targetWords = (t: SheetTarget, files?: readonly SheetFileDef[]): string => `${fileWord(t.file, files)} ← ${t.tab}`;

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
export function sheetTargetsRefusal(countries: readonly string[] | null | undefined, targets: readonly SheetTarget[], files?: readonly SheetFileDef[], held?: readonly SheetTarget[]): string | null {
  const need = targetCountriesOf(countries);
  // a file the owner removed from his list cannot be chosen again (an old task keeps showing it)
  // (an entry the task already holds stays as it is: only a NEW choice has to be in the list)
  if (files)
    for (const t of targets) {
      if (files.some((f) => f.key === t.file) || held?.some((h) => h.country === t.country && h.file === t.file && h.tab === t.tab)) continue;
      return `ملف الشيت «${fileWord(t.file)}» مش بقايمة الملفات — اختار واحد من: ${files.map((f) => `${f.label} (${f.key})`).join("، ")}`;
    }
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

// ───────────────────────────── the owner's list of sheet files (step 18) ─────────────────────────────

/** One file of the owner's list: a name and a link. The site only OPENS it (D222): it never reads or writes a sheet. */
export interface SheetFileDef {
  key: string;
  label: string;
  /** https link, or null while the owner has not typed one */
  url: string | null;
}

export const MAX_SHEET_FILES = 20;
export const DEFAULT_SHEET_FILES: readonly SheetFileDef[] = SHEET_FILES.map((k) => ({ key: k, label: SHEET_FILE_WORDS[k]!, url: null }));
const BUILT_IN = new Set<string>(SHEET_FILES);

/** A saved link: https only, no credentials in it, a sane size. */
export function cleanSheetUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.href.length > 500) return null;
    return u.href;
  } catch {
    return null;
  }
}

/** What is saved → the list. Nothing saved (or an unreadable value) = the three built-in files, as before this step. */
export function sheetFilesOf(raw: unknown): SheetFileDef[] {
  if (!Array.isArray(raw)) return DEFAULT_SHEET_FILES.map((f) => ({ ...f }));
  const out: SheetFileDef[] = [];
  for (const r of raw) {
    const o = r as { key?: unknown; label?: unknown; url?: unknown } | null;
    if (!o || typeof o.key !== "string" || !SHEET_FILE_KEY.test(o.key) || typeof o.label !== "string" || !o.label.trim() || out.some((x) => x.key === o.key)) continue;
    out.push({ key: o.key, label: o.label.trim().slice(0, 60), url: cleanSheetUrl(o.url) });
  }
  // the three built-in files are never lost: a list that lacks one gets it back at the end
  for (const d of DEFAULT_SHEET_FILES) if (!out.some((x) => x.key === d.key)) out.push({ ...d });
  return out.slice(0, MAX_SHEET_FILES);
}

export type SheetFilesCheck = { ok: true; files: SheetFileDef[] } | { ok: false; message: string };

/**
 * The owner's edit of the list (add · rename · re-link · remove · reorder). A new file comes with `key: null` and the server gives it one; the built-in three can be renamed and re-linked but not removed; a link must be https.
 * `newKey` makes a fresh key (a parameter so this stays pure).
 */
export function checkSheetFiles(input: unknown, newKey: () => string): SheetFilesCheck {
  if (!Array.isArray(input)) return { ok: false, message: "القايمة مش مفهومة" };
  if (input.length > MAX_SHEET_FILES) return { ok: false, message: `أكتر من ${MAX_SHEET_FILES} ملف ما بيصير` };
  const files: SheetFileDef[] = [];
  for (const r of input) {
    const o = r as { key?: unknown; label?: unknown; url?: unknown } | null;
    const label = typeof o?.label === "string" ? o.label.trim() : "";
    if (!label || label.length > 60) return { ok: false, message: "كل ملف لازم اسم (لحد 60 حرف)" };
    const rawUrl = typeof o?.url === "string" ? o.url.trim() : "";
    const url = cleanSheetUrl(rawUrl);
    if (rawUrl && !url) return { ok: false, message: `رابط «${label}» لازم يبدأ بـ https:// وبلا اسم مستخدم أو كلمة سر وما يزيد عن 500 حرف` };
    let key: string;
    if (o?.key === null || o?.key === undefined) key = newKey();
    else if (typeof o.key === "string" && SHEET_FILE_KEY.test(o.key)) key = o.key;
    else return { ok: false, message: "مفتاح ملف مش صحيح" };
    if (files.some((f) => f.key === key)) return { ok: false, message: "ملف مكرّر بالقايمة" };
    files.push({ key, label, url });
  }
  for (const k of BUILT_IN) if (!files.some((f) => f.key === k)) return { ok: false, message: `«${SHEET_FILE_WORDS[k]}» ملف أساسي: بتقدر تغيّر اسمو ورابطو بس ما بتشيلو` };
  if (new Set(files.map((f) => f.label)).size !== files.length) return { ok: false, message: "في ملفين بنفس الاسم" };
  return { ok: true, files };
}

/** The name of a file in the owner's words: from his list, else the built-in word, else a plain note (an old task may name a file he removed). */
export function fileWord(key: string, files?: readonly SheetFileDef[]): string {
  return files?.find((f) => f.key === key)?.label ?? SHEET_FILE_WORDS[key] ?? "ملف انشال من القايمة";
}
