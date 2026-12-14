/**
 * STAFF NAMES FOR THE AI (step 18, note §0 decision 6), pure. The owner's setting `ai.staff_names` starts on CODES («موظفة ١ · ٢»): a model never reads a staff member's name or key. The real name stays on the site's own screens; the
 * owner always sees it. «بالأسماء» (the real names to the model) is the owner's own choice, with a confirmation, logged.
 *
 * How it works: everything that goes to a model passes `out` (a name or a key becomes the person's code); what comes back from a model passes `toKey` (a code in a tool's input becomes the key, so «موظفة ٢» can be an assignee)
 * and `toName` (a code in an answer becomes the real name, for the owner's screen). A name is matched as a plain piece of text on purpose (Arabic attaches letters to a word: «لأميرة»): it can over-mask, never under-mask.
 * Keys are matched as whole words. Only people are masked (the agents' keys are not staff).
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

/** The mask of these people. The code of a person follows the order of their keys, so it is the same every time. */
export function buildStaffMask(people: readonly StaffPerson[]): StaffMask {
  const sorted = [...people].filter((p) => p.key).sort((a, b) => a.key.localeCompare(b.key));
  const codes: Record<string, string> = {};
  const byNumber = new Map<number, StaffPerson>();
  sorted.forEach((p, i) => {
    codes[p.key] = `موظفة ${arabicNumber(i + 1)}`;
    byNumber.set(i + 1, p);
  });
  // what to hide for each person: the key (a whole word), the whole name, and each word of the name that is long enough to be a name of its own
  const needles: { re: RegExp; code: string; len: number }[] = [];
  for (const p of sorted) {
    const code = codes[p.key]!;
    needles.push({ re: new RegExp(`(?<![A-Za-z0-9_])${escape(p.key)}(?![A-Za-z0-9_])`, "giu"), code, len: p.key.length });
    const name = p.name.trim();
    if (name.length >= 2 && name.toLowerCase() !== p.key.toLowerCase()) needles.push({ re: new RegExp(escape(name), "giu"), code, len: name.length });
    for (const word of name.split(/\s+/)) if (word.length >= 3 && word !== name) needles.push({ re: new RegExp(escape(word), "giu"), code, len: word.length });
  }
  needles.sort((a, b) => b.len - a.len);
  const hide = (s: string) => needles.reduce((t, n) => t.replace(n.re, n.code), s);
  const swap = (s: string, as: (p: StaffPerson) => string) =>
    s.replace(CODE, (whole, num: string) => {
      const p = byNumber.get(westernNumber(num));
      return p ? as(p) : whole;
    });
  return {
    out: <T,>(v: T) => walk(v, hide) as T,
    toKey: <T,>(v: T) => walk(v, (s) => swap(s, (p) => p.key)) as T,
    toName: (text) => swap(text, (p) => p.name),
    codes,
  };
}
