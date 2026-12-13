/**
 * v7 · 9-A (D269) · RESULT TYPES AND SOURCES AS DATA (the owner's decision 15, 12 Dec; docs/design/BUILD-ORDER.md «Step 9-A»).
 * «النتائج» has no fixed list of categories: a type is a row (`ResultType`), a source is a row (`ResultSource`), and a kind of task nobody has met never needs code to get its own type. What lives in
 * code is only the fence: how a name is compared, what a name may not be, how many rows there may be, who sees a type, and the seed of the eight kinds that existed before (so nothing the owner sees changes).
 *
 * The fence of «a type that appears by itself» (and of a source): the name is normalised before it is compared (spaces, marks, look-alike and invisible characters) · it must be unique after that ·
 * it cannot be a reserved word (the owner's own words and the names of the places) nor the name of a hidden or merged row · it is plain text, capped, never markup, never a link · there is a cap on how many
 * rows can exist, and past it a name is refused with a sentence. A row that arrives from an agent's own task starts «new», visible to the owner only. Pure: no database, no clock.
 */
import { CAPABILITIES, can, type Capability, type RoleKey } from "./roles";

// ───────────────────────────── the numbers (written in the pull request) ─────────────────────────────

/** how many types / sources can exist (the seed's eight and a handful the owner makes included) */
export const MAX_TYPES = 40;
export const MAX_SOURCES = 60;
/** rows an agent made that the owner has not accepted yet: past this a new agent name is refused, so one agent cannot fill every place with junk */
export const MAX_NEW_TYPES = 8;
export const MAX_NEW_SOURCES = 15;
/** a name: at most this many characters, as the owner reads it */
export const NAME_MAX = 40;
/** a task may name this many types, and declare this many sources */
export const TYPES_PER_TASK = 3;
export const SOURCES_PER_TASK = 12;

/** words a type or a source may not be named: the owner's own words on the results board and the names of the places (a test pins that every place's name is here) */
export const RESERVED_NAMES: readonly string[] = [
  "الكل",
  "طلباتي",
  "بانتظار قرارك",
  "فيها مشكلة",
  "جديد",
  "الرئيسية",
  "النتائج",
  "الإعلانات",
  "الأرقام",
  "المهام",
  "القواعد",
  "الإعدادات",
  "المزيد",
  "المساعد",
  "التشغيل",
  "الأهداف والتشغيل",
];

// ───────────────────────────── comparing names ─────────────────────────────

/** letters that look like a Latin one and are not (Cyrillic, Greek): taken to the Latin one before comparing, so «Ѕale» is «Sale» */
const LOOKALIKE: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", к: "k", м: "m", т: "t", в: "b", н: "h",
  α: "a", ο: "o", ρ: "p", ν: "v", ι: "i", κ: "k", τ: "t", υ: "u", χ: "x", ε: "e",
};
/** invisible characters of every kind: ignored when drawn, the format and control ones, the braille blank, the tag characters, the variation selectors */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\u2800\u00AD\u034F\u061C\u115F\u1160\u3164]/gu;
const MARKS = /[\u064B-\u065F\u0670\u0640]/g;
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** the name as it is shown: one space between words, no invisible characters, the letters as typed */
export function displayName(raw: string): string {
  return raw.normalize("NFKC").replace(/[\t\n\r。]/g, (c) => (c === "。" ? "." : " ")).replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
}

/** the name as it is compared: no spaces, no marks of the voice, one spelling of the letters people mix, look-alikes taken to the Latin one, lower case */
export function normalizeName(raw: string): string {
  return displayName(raw)
    .normalize("NFKD") // an accent on a Latin letter is its own mark, then taken off
    .replace(MARKS, "")
    .replace(/\p{M}/gu, "") // accents on Latin letters
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىیی]/g, "ي") // alef maqsura, Persian and Urdu ye
    .replace(/ک/g, "ك") // Persian kaf
    .replace(/[ةہھۀ]/g, "ه")
    .replace(/ڤ/g, "ف")
    .replace(/ں/g, "ن")
    .replace(/ے/g, "ي")
    .replace(/[ؤ]/g, "و")
    .replace(/[ئ]/g, "ي")
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf))
    .toLowerCase()
    .replace(/[Ѐ-ӿͰ-Ͽ]/g, (c) => LOOKALIKE[c] ?? c)
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

const RESERVED_NORM: ReadonlySet<string> = new Set(RESERVED_NAMES.map(normalizeName));
/** «كل» is «الكل» and «الكل» is «كل»: a reserved word is reserved with and without its «ال» */
const reservedNorm = (norm: string): boolean => RESERVED_NORM.has(norm) || RESERVED_NORM.has(`ال${norm}`) || (norm.startsWith("ال") && RESERVED_NORM.has(norm.slice(2)));
export const isReservedName = (raw: string): boolean => reservedNorm(normalizeName(raw));

// ───────────────────────────── the fence ─────────────────────────────

export type Origin = "seed" | "person" | "agent";

export interface NameRow {
  key: string;
  /** accepted · new — only for the cap on rows an agent made (the owner has not looked at them yet) */
  status?: string;
  nameNorm: string;
  hidden: boolean;
  mergedInto: string | null;
}

export type Fenced = { ok: true; name: string; norm: string; /** a row of that name already exists and is in use: the card goes under it */ existing: NameRow | null } | { ok: false; reason: "empty" | "long" | "markup" | "link" | "reserved" | "retired" | "cap" | "too_many_new"; sentence: string };

const WHAT = { type: "نوع نتيجة", source: "مصدر" } as const;

/**
 * May a name that nobody has met become a row? `rows` are the rows that exist now (hidden and merged included), `cap` how many may exist.
 * A name that already exists and is in use is not new: it comes back as `existing` and nothing is created. A name of a hidden or merged row is refused: the owner retired it, an agent does not bring it back.
 */
export function fenceName(raw: string, rows: readonly NameRow[], kind: "type" | "source", origin: Origin = "person"): Fenced {
  const what = WHAT[kind];
  const cap = kind === "type" ? MAX_TYPES : MAX_SOURCES;
  const name = displayName(raw);
  if (!name) return { ok: false, reason: "empty", sentence: `اسم ${what} فاضي` };
  if (name.length > NAME_MAX) return { ok: false, reason: "long", sentence: `اسم ${what} أطول من ${NAME_MAX} حرف` };
  if (/[<>`{}\\]/.test(name) || name.startsWith("@")) return { ok: false, reason: "markup", sentence: `اسم ${what} نص عادي بلا رموز` };
  if (/\b[a-z]{3,10}:\S|www\.|:\/\/|\S\.\p{L}{2,}/iu.test(name)) return { ok: false, reason: "link", sentence: `اسم ${what} ما بيكون رابط` };
  const norm = normalizeName(name);
  // a name has no use for a long run of digits: a phone number written with any separator ends here (so a year range is written short: «2025-26»)
  if ((norm.match(/\d/g) ?? []).length >= 7) return { ok: false, reason: "markup", sentence: `اسم ${what} ما بيحمل أرقام طويلة` };
  if (!norm) return { ok: false, reason: "empty", sentence: `اسم ${what} فاضي` };
  if (reservedNorm(norm)) return { ok: false, reason: "reserved", sentence: `«${name}» كلمة محجوزة بالموقع، اختار اسم تاني لل${what}` };
  const hit = rows.find((r) => r.nameNorm === norm);
  if (hit) {
    if (hit.hidden || hit.mergedInto) return { ok: false, reason: "retired", sentence: `«${name}» ${what} المالك وقّفه أو دمجه، ما برجع لحاله` };
    return { ok: true, name, norm, existing: hit };
  }
  // the cap counts the rows in use: a hidden or merged row still holds its name (it stays refused) but gives its place back, so the owner frees room by hiding or merging
  if (rows.filter((r) => !r.hidden && !r.mergedInto).length >= cap) return { ok: false, reason: "cap", sentence: `وصلنا الحد الأقصى (${cap}) من ${kind === "type" ? "أنواع النتائج" : "المصادر"}: «${name}» ما انضاف، المالك بيخفي أو بيدمج من الإعدادات` };
  const newCap = kind === "type" ? MAX_NEW_TYPES : MAX_NEW_SOURCES;
  if (origin === "agent" && rows.filter((r) => r.status === "new" && !r.hidden && !r.mergedInto).length >= newCap) return { ok: false, reason: "too_many_new", sentence: `في ${newCap} ${kind === "type" ? "أنواع" : "مصادر"} جديدة لسا ما قبلها المالك: «${name}» ما انضاف لحد ما يقبلها أو يمسحها` };
  return { ok: true, name, norm, existing: null };
}

/**
 * How a row that appears by itself starts. One that comes from an agent's own task (its key pushed the task or logged the run) starts «new»: the owner sees it, nobody else, with one button («سكّرها»);
 * one a signed-in person declared on the task's form starts as that person set it (accepted).
 */
export const startStatus = (origin: Origin): "accepted" | "new" => (origin === "agent" ? "new" : "accepted");

// ───────────────────────────── what a role sees ─────────────────────────────

export interface TypeView {
  key: string;
  nameAr: string;
  sortOrder: number;
  hidden: boolean;
  mergedInto: string | null;
  needs: string;
  numbersOnly: boolean;
  status: string;
}

/** a type is read by the owner when it is new; by anyone else only once accepted, and only with the capability its cards need */
export function typeVisibleTo(role: RoleKey | null, t: Pick<TypeView, "needs" | "status">): boolean {
  // null = the code of the site (a job, the migration, a test). A screen or a door that answers a person passes that person's role, never null: `tests/result-types.test.ts` pins who may pass it
  if (role === null) return true;
  if (t.status === "new") return role === "OWNER";
  if (!t.needs) return true;
  // a stored capability that is not one the site knows (a typo, a renamed one) reads as «nobody»: it never opens a type, and never breaks the board
  return (CAPABILITIES as readonly string[]).includes(t.needs) && can(role, t.needs as Capability);
}

/** follow a merge to the type that stands: a chain is followed, a loop stops where it began (never an endless walk) */
export function standingType<T extends { key: string; mergedInto: string | null }>(types: readonly T[], key: string): T | null {
  const by = new Map(types.map((t) => [t.key, t]));
  let cur = by.get(key) ?? null;
  const seen = new Set<string>();
  while (cur?.mergedInto && !seen.has(cur.key)) {
    seen.add(cur.key);
    const next = by.get(cur.mergedInto);
    if (!next) break;
    cur = next;
  }
  return cur;
}

/** merging `from` into `to` is refused when it would make a loop, merge a row into itself, or point at a row that does not exist */
export function mergeRefusal(rows: readonly { key: string; mergedInto: string | null }[], from: string, to: string): string | null {
  if (from === to) return "ما بينفع تدمج الشي بنفسو";
  if (!rows.some((r) => r.key === from) || !rows.some((r) => r.key === to)) return "واحد من الاتنين مش موجود";
  const end = standingType(rows, to);
  if (end && end.key === from) return "هيك بيصير لفّة: الاتنين بيشيروا على بعض";
  return null;
}

/** the chips the board draws: not hidden, not merged, in the order the owner set (a type nobody may see is not here) */
export const chipTypes = <T extends TypeView>(types: readonly T[], role: RoleKey | null): T[] =>
  types.filter((t) => !t.hidden && !t.mergedInto && typeVisibleTo(role, t)).sort((a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr));

// ───────────────────────────── the eight kinds of before ─────────────────────────────

/** The eight kinds D239 knew, as the types they become: the key is the kind's own name, the name is what the owner read (`KIND_AR`). Seeded by the migration; an old card and an agent that still sends a kind map to these. */
export const SEED_TYPES: readonly { key: string; nameAr: string }[] = [
  { key: "supplier", nameAr: "مورد" },
  { key: "competitor", nameAr: "منافس" },
  { key: "product_idea", nameAr: "فكرة منتج" },
  { key: "reference_links", nameAr: "روابط مرجعية" },
  { key: "influencer", nameAr: "مشاهير" },
  { key: "watch_alert", nameAr: "تنبيه مراقبة" },
  { key: "ads_round", nameAr: "جولة إعلانات" },
  { key: "summary", nameAr: "ملخص" },
];

/** A type that arrives by itself gets a key of its own: `t-` and eight lower-case hex characters from a random source (the caller gives the bytes, so this stays pure). */
export const newTypeKey = (random: Uint8Array): string => `t-${[...random.slice(0, 4)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;

// ───────────────────────────── a source ─────────────────────────────

export const SOURCE_KINDS = ["site", "search", "topic", "feed"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export const SOURCE_KIND_AR: Record<SourceKind, string> = { site: "موقع", search: "بحث", topic: "توبيك تيليجرام", feed: "تدفّق" };

/** A topic marked «فيه بيانات زباين» is never a source (nor does it ever feed a type): the check is on the topic's own key, which the source carries. */
export function sourceRefusal(kind: string, topicKey: string | null, customerTopics: readonly string[]): string | null {
  if (!(SOURCE_KINDS as readonly string[]).includes(kind)) return "نوع المصدر مش معروف";
  if (kind === "topic") {
    if (!topicKey) return "مصدر من نوع توبيك لازم يسمّي التوبيك";
    if (customerTopics.includes(topicKey)) return "هاد التوبيك فيه بيانات زباين، ما بيصير مصدر";
  } else if (topicKey) return "التوبيك بس لمصدر من نوع توبيك";
  return null;
}

/** a task's own list (types or sources): keys only, no repeats, at most `max`, in the order given */
export function cleanKeyList(input: readonly string[] | null | undefined, max: number): string[] {
  const out: string[] = [];
  for (const k of input ?? []) if (typeof k === "string" && k && !out.includes(k) && out.length < max) out.push(k);
  return out;
}
