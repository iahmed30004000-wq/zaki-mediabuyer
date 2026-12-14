/**
 * v7 · 9-C (D280) · BUSINESS LINES AS DATA (the owner's decision 25, 13 Dec 03:08; docs/design/BUILD-ORDER.md «Step 9-C»).
 * A line is a LABEL and a FILTER on a task: it is never a place, a tab, a permission or a rule, and no number reads it. A line is a row (`BusinessLine`): a stable key, its name, a short note in the owner's own words, the countries it is for,
 * its place in his order, hidden or not, and the line it was merged into. No list of lines lives in code: nothing here seeds one. Only the owner makes, renames, reorders, hides or merges a line; an agent never makes one.
 * The fence is the one of the result types (names are compared after normalising, unique, not a reserved word, plain text, capped, never a link or a number long enough to be a phone) with the filter's own words reserved.
 * Pure: no database, no clock.
 */
import { GENERAL } from "./country-scope";
import { RESERVED_NAMES, displayName, mergeRefusal, normalizeName, standingType } from "./result-types";

// ───────────────────────────── the numbers (written in the pull request) ─────────────────────────────

/** how many lines can exist (a safety cap) */
export const MAX_LINES = 24;
export const NAME_MAX = 40;
/** the note is the owner's own words about the line (where and when) */
export const NOTE_MAX = 160;
/** a task may carry this many lines (or «عام»: it serves them all) */
export const LINES_PER_TASK = 8;
/** countries one line may name */
export const COUNTRIES_PER_LINE = 12;

/** «عام» on a task: the same word the countries use for «all» */
export const LINE_GENERAL = GENERAL;
export const LINE_GENERAL_WORDS = "عام";
export const NO_LINE_WORDS = "بلا خط";

/** words a line may not be named: the filter's own («الكل» · «بلا خط» · «عام») and the names of the places */
export const LINE_RESERVED: readonly string[] = [...RESERVED_NAMES, "بلا خط", "بدها خط", "عام", "بلا"];
const RESERVED_NORM: ReadonlySet<string> = new Set(LINE_RESERVED.map(normalizeName));
const reserved = (norm: string): boolean => RESERVED_NORM.has(norm) || RESERVED_NORM.has(`ال${norm}`) || (norm.startsWith("ال") && RESERVED_NORM.has(norm.slice(2)));

// ───────────────────────────── the fence ─────────────────────────────

export interface LineRow {
  key: string;
  nameAr: string;
  nameNorm: string;
  note: string;
  countries: string[];
  sortOrder: number;
  hidden: boolean;
  mergedInto: string | null;
}

export type FencedLine = { ok: true; name: string; norm: string } | { ok: false; sentence: string };

const plain = (text: string, what: string): string | null => {
  if (/[<>`{}\\]/.test(text) || text.startsWith("@")) return `${what} نص عادي بلا رموز`;
  if (/\b[a-z]{3,10}:\S|www\.|:\/\/|\S\.\p{L}{2,}/iu.test(text)) return `${what} ما بيكون رابط`;
  return null;
};

/**
 * May this name be a line? `rows` are the lines that exist now (hidden and merged included); `except` is the line being renamed (its own name is not a clash).
 * A name nobody has used, plain, short, not reserved; the name of a hidden or merged line is refused (the owner retired it).
 */
export function fenceLine(raw: string, rows: readonly Pick<LineRow, "key" | "nameNorm" | "hidden" | "mergedInto">[], opts: { except?: string; isNew?: boolean } = {}): FencedLine {
  const name = displayName(raw);
  if (!name) return { ok: false, sentence: "اسم الخط فاضي" };
  if (name.length > NAME_MAX) return { ok: false, sentence: `اسم الخط أطول من ${NAME_MAX} حرف` };
  const bad = plain(name, "اسم الخط");
  if (bad) return { ok: false, sentence: bad };
  const norm = normalizeName(name);
  if (!norm) return { ok: false, sentence: "اسم الخط فاضي" };
  // a name has no use for a long run of digits: a phone number written with any separator ends here
  if ((norm.match(/\d/g) ?? []).length >= 7) return { ok: false, sentence: "اسم الخط ما بيحمل أرقام طويلة" };
  if (reserved(norm)) return { ok: false, sentence: `«${name}» كلمة محجوزة بالموقع، اختار اسم تاني للخط` };
  const hit = rows.find((r) => r.nameNorm === norm && r.key !== opts.except);
  if (hit) return { ok: false, sentence: hit.hidden || hit.mergedInto ? `«${name}» خط وقّفتو أو دمجتو، ما برجع لحالو` : "في خط بنفس الاسم" };
  if (opts.isNew && rows.length >= MAX_LINES) return { ok: false, sentence: `وصلنا لأقصى عدد خطوط (${MAX_LINES})` };
  return { ok: true, name, norm };
}

/** the note: the owner's words, plain text, capped (the empty note is allowed) */
export function fenceNote(raw: string): { ok: true; note: string } | { ok: false; sentence: string } {
  const note = displayName(raw);
  if (note.length > NOTE_MAX) return { ok: false, sentence: `الملاحظة أطول من ${NOTE_MAX} حرف` };
  const bad = note ? plain(note, "الملاحظة") : null;
  return bad ? { ok: false, sentence: bad } : { ok: true, note };
}

/** the countries of a line: codes of countries the site has a row for, no repeats, none invented (his words about a country the site does not have stay in the note) */
export function fenceCountries(raw: readonly string[], known: readonly string[]): { ok: true; countries: string[] } | { ok: false; sentence: string } {
  const list = [...new Set(raw.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  if (list.length > COUNTRIES_PER_LINE) return { ok: false, sentence: `أكتر من ${COUNTRIES_PER_LINE} بلد لخط واحد` };
  const unknown = list.find((c) => !known.includes(c));
  return unknown ? { ok: false, sentence: `البلد ${unknown} مش بالموقع، ضيفو من الإعدادات أول وبعدين اربطو بالخط` } : { ok: true, countries: list };
}

// ───────────────────────────── what the owner may do ─────────────────────────────

/** merging a line into another: no loop, no self, one that exists, one the owner has not hidden (a retired line is no place to send the others) */
export function lineMergeRefusal(rows: readonly Pick<LineRow, "key" | "hidden" | "mergedInto">[], from: string, to: string): string | null {
  const refused = mergeRefusal(rows, from, to);
  if (refused) return refused;
  // the line it stands for after its own merges is the real target: a hidden one (or one folded into a hidden one) is no place to send the others
  const target = standingLine(rows, to) ?? rows.find((r) => r.key === to)!;
  return target.hidden ? "ادمج بخط ظاهر" : null;
}

/** a new order: keys that exist, none twice (the lines it does not name follow, in the order they have) */
export function lineOrderRefusal(existing: readonly string[], order: readonly string[]): string | null {
  if (new Set(order).size !== order.length) return "في خط مكرّر بالترتيب";
  return order.some((k) => !existing.includes(k)) ? "في خط بالترتيب مش موجود" : null;
}

// ───────────────────────────── on a task ─────────────────────────────

/** the lines offered on a form: not hidden, not merged, in the owner's order */
export const offeredLines = <T extends Pick<LineRow, "hidden" | "mergedInto" | "sortOrder" | "nameAr">>(rows: readonly T[]): T[] =>
  rows.filter((r) => !r.hidden && !r.mergedInto).sort((a, b) => a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr));

/**
 * The lines a task is set to carry, checked against the lines that exist. One or several of the lines on offer, or «عام» alone (it serves them all); a hidden or merged line stays where it already is (`current`) but is never
 * ADDED; none twice; at most `LINES_PER_TASK`. An empty list takes the line off («بلا خط»). Returns the list as it is stored, or the sentence.
 */
export function checkTaskLines(asked: readonly string[], rows: readonly Pick<LineRow, "key" | "hidden" | "mergedInto">[], current: readonly string[] = []): { ok: true; lines: string[] } | { ok: false; sentence: string } {
  const list = [...new Set(asked.map((k) => k.trim()).filter(Boolean))];
  if (list.length > LINES_PER_TASK) return { ok: false, sentence: `أكتر من ${LINES_PER_TASK} خطوط لمهمة وحدة` };
  if (list.includes(LINE_GENERAL)) return list.length === 1 ? { ok: true, lines: [LINE_GENERAL] } : { ok: false, sentence: "«عام» لحالو: ما بينخلط مع خطوط" };
  for (const k of list) {
    const row = rows.find((r) => r.key === k);
    if (!row) return { ok: false, sentence: "هاد الخط مش موجود، الخطوط بيضيفها المالك من الإعدادات ← متقدّم" };
    if ((row.hidden || row.mergedInto) && !current.includes(k)) return { ok: false, sentence: "هاد الخط موقّف أو مدموج، ما بينضاف لمهمة" };
  }
  return { ok: true, lines: list };
}

/** the line a stored key stands for after merges (a merged line reads as the one it was folded into) */
export const standingLine = <T extends Pick<LineRow, "key" | "mergedInto">>(rows: readonly T[], k: string): T | null => standingType(rows, k);

/** the words a task's lines read as: the names (merged ones as the line they stand for, no repeats), «عام», or «بلا خط» */
export function lineWords(lines: readonly string[] | null | undefined, rows: readonly Pick<LineRow, "key" | "nameAr" | "mergedInto">[]): string {
  const list = lines ?? [];
  if (!list.length) return NO_LINE_WORDS;
  if (list.includes(LINE_GENERAL)) return LINE_GENERAL_WORDS;
  const names = [...new Set(list.map((k) => standingLine(rows, k)?.nameAr).filter((n): n is string => !!n))];
  // a stored key with no row (a row that was lost) reads «—», never «بلا خط» (the task does have a line, we just cannot name it)
  return names.length ? names.join(" · ") : "—";
}

/** a task has no line: nothing stored (the list «بدها خط» holds these) */
export const needsLine = (lines: readonly string[] | null | undefined): boolean => !lines || lines.length === 0;

// ───────────────────────────── the filter of «المهام» and «النتائج» (v7 · 9-C part 2) ─────────────────────────────

/** `?line=none` = «بلا خط» (a line key is any other value) */
export const LINE_FILTER_NONE = "none";

export type LineChoice = { kind: "all" } | { kind: "none" } | { kind: "line"; key: string };

/**
 * What the address asks for: «الكل» (nothing, or a key that is no line), «بلا خط», or a line (a merged one stands as the line it was folded into). A hidden line may be asked for by an old address: it still filters, it is just not offered.
 */
export function lineChoiceOf(raw: string | null | undefined, rows: readonly Pick<LineRow, "key" | "mergedInto">[]): LineChoice {
  const k = (raw ?? "").trim();
  if (!k) return { kind: "all" };
  if (k === LINE_FILTER_NONE) return { kind: "none" };
  const stands = standingLine(rows, k);
  return stands ? { kind: "line", key: stands.key } : { kind: "all" };
}

/** does a task with these stored lines show under the line `key`? «عام» serves them all (it shows under every line); a merged key counts as the line it stands for */
export function carriesLine(lines: readonly string[] | null | undefined, rows: readonly Pick<LineRow, "key" | "mergedInto">[], key: string): boolean {
  const list = lines ?? [];
  if (list.includes(LINE_GENERAL)) return true;
  return list.some((k) => standingLine(rows, k)?.key === key);
}

/** the keys of the tasks that show under a choice, in memory (never a query per line); `null` = no choice, everything shows */
export function keysUnder<T extends { key: string; lines?: readonly string[] | null }>(jobs: readonly T[], rows: readonly Pick<LineRow, "key" | "mergedInto">[], choice: LineChoice): Set<string> | null {
  if (choice.kind === "all") return null;
  const key = choice.kind === "line" ? choice.key : null;
  return new Set(jobs.filter((j) => (key ? carriesLine(j.lines, rows, key) : needsLine(j.lines))).map((j) => j.key));
}

export interface LineOption {
  key: string;
  nameAr: string;
  /** how many tasks (over every task, whatever the country and the other filters); `null` when not shown to this reader */
  count: number | null;
}

export interface LineFilterView {
  /** the lines on offer in the owner's order (hidden and merged ones are not offered) */
  options: LineOption[];
  /** «بلا خط»: shown only when some task has none; the count only for the owner */
  none: { count: number | null } | null;
  chosen: LineChoice;
}

/**
 * The filter box of the lines, folded in memory from the one read of the tasks. The owner sees every line he has with the zero beside the ones with no work; any other role is offered only the lines of the tasks it may see (no zero, no count, no note).
 * A task with several lines counts under each of them and a «عام» task under all, so the counts never add up to «الكل» and no screen sums them.
 */
export function lineFilterOf(jobs: readonly { key?: string; lines?: readonly string[] | null }[], rows: readonly LineRow[], opts: { owner: boolean; chosen: LineChoice }): LineFilterView {
  const options: LineOption[] = [];
  for (const r of offeredLines(rows)) {
    const n = jobs.filter((j) => carriesLine(j.lines, rows, r.key)).length;
    if (opts.owner) options.push({ key: r.key, nameAr: r.nameAr, count: n });
    else if (n > 0) options.push({ key: r.key, nameAr: r.nameAr, count: null });
  }
  const without = jobs.filter((j) => needsLine(j.lines)).length;
  return { options, none: without > 0 ? { count: opts.owner ? without : null } : null, chosen: opts.chosen };
}

/** the words of each task's lines (names only, never the note), by task key: for the small label on a row */
export function lineWordsByKey(jobs: readonly { key: string; lines?: readonly string[] | null }[], rows: readonly Pick<LineRow, "key" | "nameAr" | "mergedInto">[]): Map<string, string> {
  return new Map(jobs.map((j) => [j.key, lineWords(j.lines, rows)] as const));
}

/** the names of a task's lines as a list (for an agent's read): «عام» as itself, merged ones as the line they stand for, no repeats; a stored key with no row is left out. Never the owner's note. */
export function lineNamesOf(lines: readonly string[] | null | undefined, rows: readonly Pick<LineRow, "key" | "nameAr" | "mergedInto">[]): string[] {
  const list = lines ?? [];
  if (list.includes(LINE_GENERAL)) return [LINE_GENERAL_WORDS];
  return [...new Set(list.map((k) => standingLine(rows, k)?.nameAr).filter((n): n is string => !!n))];
}

/** the lines are the owner's own plans: their counts, the lines with no work, the note and the «بدها خط» assign list are his alone (a manager controls tasks, not lines) */
export const linesAreHis = (role: string | null | undefined, demo = false): boolean => role === "OWNER" && !demo;
