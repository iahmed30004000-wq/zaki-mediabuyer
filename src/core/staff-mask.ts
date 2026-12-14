/**
 * STAFF NAMES FOR THE AI (step 18, note §0 decision 6), pure. The owner's setting `ai.staff_names` starts on CODES («موظفة ١ · ٢»): a model never reads a staff member's name or key. The real name stays on the site's own screens; the
 * owner always sees it. «بالأسماء» (the real names to the model) is the owner's own choice, with a confirmation, logged.
 *
 * How it works: everything that goes to a model passes `out` (a name or a key becomes the person's code); what comes back from a model passes `toKey` (a code in a tool's input becomes the key, so «موظفة ٢» can be an assignee)
 * and `toName` (a code in an answer becomes the real name, for the owner's screen). A name is matched as a plain piece of text on purpose (Arabic attaches letters to a word: «لأميرة»): it can over-mask; a spelling the owner types differently (إيمان / ايمان) still matches.
 * Keys and Latin names are matched as whole words; Arabic names forgive alef/ya/ta-marbuta forms and marks. Only people are masked (the agents' keys are not staff).
 */
export type StaffNames = "codes" | "names";

/** The saved setting. Anything that is not a complete «names» (with who and when) is «codes». */
export interface StaffNamesSetting {
  mode: StaffNames;
  by: string | null;
  at: string | null;
}
export const STAFF_CODES: StaffNamesSetting = { mode: "codes", by: null, at: null };

export function parseStaffNames(v: unknown): StaffNamesSetting {
  if (!v || typeof v !== "object") return STAFF_CODES;
  const o = v as Record<string, unknown>;
  if (o.mode !== "names" || typeof o.by !== "string" || !o.by || typeof o.at !== "string" || Number.isNaN(Date.parse(o.at))) return STAFF_CODES;
  return { mode: "names", by: o.by, at: o.at };
}

export interface StaffPerson {
  key: string;
  name: string;
}

export interface StaffMask {
  /** a copy of the value (any depth) where every staff name and key is its code */
  out: <T>(v: T) => T;
  /** a copy where every code is the person's key (a model's tool input) */
  toKey: <T>(v: T) => T;
  /** a text where every code is the person's real name (an answer, for the owner) */
  toName: (text: string) => string;
  /** key → code, for the screen that shows the owner what the model sees */
  codes: Record<string, string>;
}

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arabicNumber = (n: number): string => String(n).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)]!);
const westernNumber = (s: string): number => Number(s.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d))));
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CODE = /موظفة\s*([٠-٩0-9]+)/g;

const walk = (v: unknown, f: (s: string) => string): unknown => {
  if (typeof v === "string") return f(v);
  if (Array.isArray(v)) return v.map((x) => walk(x, f));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x, f)]));
  return v;
};

export const NO_MASK: StaffMask = { out: (v) => v, toKey: (v) => v, toName: (t) => t, codes: {} };

/** A name as a pattern that forgives how Arabic is written: the forms of alef, ya and ta marbuta are one letter each, and a mark or a tatweel may sit between letters. */
const MARKS = "[\\u064B-\\u065F\\u0670\\u0640]*";
function loose(text: string): string {
  return [...text]
    .map((ch) => {
      const c = /[اأإآٱ]/.test(ch) ? "[اأإآٱ]" : /[ىيئ]/.test(ch) ? "[ىيئ]" : /[ةه]/.test(ch) ? "[ةه]" : escape(ch);
      return c;
    })
    .join(MARKS);
}
const hasArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

/** The mask of these people. The code of a person follows the order of their keys, so it is the same every time; a code lives for one call (a history is masked again from the directory of that moment). */
export function buildStaffMask(people: readonly StaffPerson[]): StaffMask {
  const sorted = [...people].filter((p) => p.key).sort((a, b) => a.key.localeCompare(b.key));
  const codes: Record<string, string> = {};
  const byNumber = new Map<number, StaffPerson>();
  sorted.forEach((p, i) => {
    codes[p.key] = `موظفة ${arabicNumber(i + 1)}`;
    byNumber.set(i + 1, p);
  });
  // what to hide for each person: the key and a Latin name (whole words), the whole Arabic name and each word of it that is long enough to be a name of its own (as plain text: Arabic attaches letters to a word)
  const needles: { pattern: string; code: string; len: number }[] = [];
  const add = (text: string, code: string) => {
    const t = text.trim();
    if (t.length < 2) return;
    needles.push({ pattern: hasArabic(t) ? loose(t) : `(?<![A-Za-z0-9_])${escape(t)}(?![A-Za-z0-9_])`, code, len: t.length });
  };
  for (const p of sorted) {
    const code = codes[p.key]!;
    add(p.key, code);
    if (p.name.trim().toLowerCase() !== p.key.toLowerCase()) add(p.name, code);
    for (const word of p.name.trim().split(/\s+/)) if (word.length >= 3 && word !== p.name.trim()) add(word, code);
  }
  needles.sort((a, b) => b.len - a.len);
  const byPattern = new Map<string, string>();
  // ONE pass over the text, longest first: a code that was just written is never read again by another needle
  const re = needles.length ? new RegExp(needles.map((n, k) => `(?<n${k}>${n.pattern})`).join("|"), "giu") : null;
  needles.forEach((n, k) => byPattern.set(`n${k}`, n.code));
  const hide = (s: string): string =>
    re
      ? s.replace(re, (...args) => {
          const groups = args[args.length - 1] as Record<string, string | undefined>;
          const hit = Object.keys(groups).find((g) => groups[g] !== undefined);
          return hit ? byPattern.get(hit)! : args[0];
        })
      : s;
  const whole = new RegExp(`^\\s*${CODE.source}\\s*$`);
  const swap = (s: string, as: (p: StaffPerson) => string) =>
    s.replace(CODE, (all, num: string) => {
      const p = byNumber.get(westernNumber(num));
      return p ? as(p) : all;
    });
  return {
    out: <T,>(v: T) => walk(v, hide) as T,
    // a tool's input: a value that IS a code is the person's key; a code inside a sentence is their name (a title the model wrote is read by people)
    toKey: <T,>(v: T) => walk(v, (s) => (whole.test(s) ? swap(s, (p) => p.key) : swap(s, (p) => p.name))) as T,
    toName: (text) => swap(text, (p) => p.name),
    codes,
  };
}
