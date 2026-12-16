/**
 * THE BANK'S INTAKE (B3 · owner's order 16/12) — pure. What the site does with the files in the Drive folder «كل الفيديوهات»: read a file's NAME, pair a package with its video, decide which entries of a package may be read,
 * and clean the script text. Nothing here reads Drive, unzips, touches a database or a clock; the reader (a later step) calls these. The site only READS the folder; the AI that moves and names the files lives outside.
 *
 * The name: PRODUCT_NUMBER_DAY_MAKER (product code · the video's number · the day YYYYMMDD or YYYY-MM-DD · who made it: the tag of Muse, of the Shabab, or the test marker), e.g. `KAMAAEYE_V183_20261216_MUSE`.
 * A name is never twice. The tags, the test marker and the limits are the owner's settings (`bank.intake`), with his starting values below; no rule is written in the reader.
 * The text is script and detailed scenario ONLY: no pictures, and nothing that looks like a customer (a phone, an email, a key) is ever kept.
 */
import { refuseIfPrivate } from "./refuse-private";

export const MAKERS = ["muse", "shabab", "test"] as const;
export type Maker = (typeof MAKERS)[number];
export const MAKER_AR: Record<Maker, string> = { muse: "ميوز", shabab: "الشباب", test: "تيست" };

export interface IntakeConfig {
  /** the tag each maker writes at the end of the name (upper case, letters and digits) */
  tags: Record<Maker, string>;
  /** the text files of a package that may be read (extensions, lower case, with the dot) */
  textExtensions: string[];
  /** the video files (extensions) */
  videoExtensions: string[];
  /** limits of a package: entries listed, bytes read from one text entry, bytes of all the text of one video */
  maxEntries: number;
  maxTextBytes: number;
  maxTotalTextBytes: number;
}

/** The owner's starting values (his word 16/12: all editable; these are the defaults). */
export const DEFAULT_INTAKE: IntakeConfig = {
  tags: { muse: "MUSE", shabab: "SHABAB", test: "TEST" },
  textExtensions: [".txt", ".md", ".json"],
  videoExtensions: [".mp4", ".mov", ".webm"],
  maxEntries: 200,
  maxTextBytes: 500_000,
  maxTotalTextBytes: 2_000_000,
};

const TAG = /^[A-Z0-9]{2,12}$/;
const EXT = /^\.[a-z0-9]{1,8}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;

/** The saved config, read safely: a part that does not hold is the owner's default, never a guess. Two makers may not share a tag (the second goes back to its default; if that clashes too, the whole tag list is the default). */
export function parseIntakeConfig(raw: unknown): IntakeConfig {
  const out: IntakeConfig = { ...DEFAULT_INTAKE, tags: { ...DEFAULT_INTAKE.tags } };
  if (!isObj(raw)) return out;
  if (isObj(raw.tags)) {
    const tags = { ...DEFAULT_INTAKE.tags };
    for (const m of MAKERS) {
      const t = raw.tags[m];
      if (typeof t === "string" && TAG.test(t.toUpperCase())) tags[m] = t.toUpperCase();
    }
    if (new Set(Object.values(tags)).size === MAKERS.length) out.tags = tags;
  }
  const exts = (v: unknown, fallback: string[]) => (Array.isArray(v) && v.length > 0 && v.length <= 12 && v.every((e) => typeof e === "string" && EXT.test(e.toLowerCase())) ? [...new Set(v.map((e: string) => e.toLowerCase()))] : fallback);
  out.textExtensions = exts(raw.textExtensions, DEFAULT_INTAKE.textExtensions);
  out.videoExtensions = exts(raw.videoExtensions, DEFAULT_INTAKE.videoExtensions);
  if (int(raw.maxEntries, 1, 2000)) out.maxEntries = raw.maxEntries;
  if (int(raw.maxTextBytes, 1_000, 5_000_000)) out.maxTextBytes = raw.maxTextBytes;
  if (int(raw.maxTotalTextBytes, 1_000, 20_000_000)) out.maxTotalTextBytes = raw.maxTotalTextBytes;
  if (out.maxTotalTextBytes < out.maxTextBytes) out.maxTotalTextBytes = out.maxTextBytes;
  return out;
}

export interface ParsedName {
  /** the name without its extension */
  base: string;
  product: string;
  /** the video's number as written (V183, 183, …), upper case */
  number: string;
  /** YYYY-MM-DD */
  dayTag: string;
  maker: Maker;
  /** the extension with its dot, lower case, "" when none */
  ext: string;
}

export type NameResult = { ok: true; value: ParsedName } | { ok: false; reason: string };

const PRODUCT = /^[A-Z][A-Z0-9]{1,39}$/;
const NUMBER = /^V?[0-9]{1,6}$/;

function dayOf(token: string): string | null {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(token);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return null;
  const dim = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  if (d > dim || y < 2020 || y > 2100) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Reads a file name by the rule. Anything that does not hold says why, in words for the screen; nothing is guessed. */
export function parseVideoName(fileName: string, cfg: IntakeConfig = DEFAULT_INTAKE): NameResult {
  if (typeof fileName !== "string" || fileName.length === 0 || fileName.length > 200) return { ok: false, reason: "اسم الملف مش صالح" };
  if (/[\\/\0]/.test(fileName)) return { ok: false, reason: "اسم الملف فيه مسار" };
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot).toLowerCase() : "";
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const parts = base.split("_");
  if (parts.length < 4) return { ok: false, reason: "الاسم لازم يكون: المنتج_الرقم_التاريخ_الصانع" };
  const tag = parts[parts.length - 1]!.toUpperCase();
  const maker = MAKERS.find((m) => cfg.tags[m] === tag);
  if (!maker) return { ok: false, reason: "علامة الصانع بآخر الاسم مش معروفة" };
  const dayTag = dayOf(parts[parts.length - 2]!);
  if (!dayTag) return { ok: false, reason: "التاريخ بالاسم مش صحيح" };
  const number = parts[parts.length - 3]!.toUpperCase();
  if (!NUMBER.test(number)) return { ok: false, reason: "رقم الفيديو بالاسم مش صحيح" };
  const product = parts.slice(0, -3).join("_").toUpperCase();
  if (!PRODUCT.test(product)) return { ok: false, reason: "رمز المنتج بالاسم مش صحيح" };
  return { ok: true, value: { base, product, number, dayTag, maker, ext } };
}

/** The key that makes a name never twice: the same four parts as the table's unique index. */
export const nameKey = (p: Pick<ParsedName, "product" | "number" | "dayTag" | "maker">): string => `${p.product}|${p.number}|${p.dayTag}|${p.maker}`;

export interface ListedFile {
  /** the file's id on Drive (opaque) */
  id: string;
  name: string;
  /** a link the owner can open */
  url?: string | null;
}

export interface Package {
  key: string;
  parsed: ParsedName;
  /** the package of text (script + scenario) */
  pack: ListedFile;
  /** the final video */
  video: ListedFile;
}

export interface Pairing {
  ready: Package[];
  /** files that cannot be taken, each with its reason: the screen says them, nothing is dropped silently */
  left: { name: string; reason: string }[];
}

/**
 * Pairs what the folder holds: a package (`.zip`) and a video with the same name make one video of the bank. A name already known (`known`, the keys of videos the bank has) is skipped; the same name twice in one listing is taken once.
 * A file with a bad name, a package with no video, a video with no package or a file of another kind stays in `left` with the reason.
 */
export function pairFiles(files: readonly ListedFile[], known: ReadonlySet<string>, cfg: IntakeConfig = DEFAULT_INTAKE): Pairing {
  const left: Pairing["left"] = [];
  const packs = new Map<string, { f: ListedFile; p: ParsedName }>();
  const videos = new Map<string, { f: ListedFile; p: ParsedName }>();
  for (const f of files) {
    const r = parseVideoName(f.name, cfg);
    if (!r.ok) {
      left.push({ name: String(f.name).slice(0, 200), reason: r.reason });
      continue;
    }
    const key = nameKey(r.value);
    if (r.value.ext === ".zip") {
      if (packs.has(key)) left.push({ name: f.name, reason: "الاسم مكرر بالمجلد" });
      else packs.set(key, { f, p: r.value });
    } else if (cfg.videoExtensions.includes(r.value.ext)) {
      if (videos.has(key)) left.push({ name: f.name, reason: "الاسم مكرر بالمجلد" });
      else videos.set(key, { f, p: r.value });
    } else left.push({ name: f.name, reason: "نوع الملف مش مقبول (ملف مضغوط أو فيديو بس)" });
  }
  const ready: Package[] = [];
  for (const [key, p] of packs) {
    if (known.has(key)) continue;
    const v = videos.get(key);
    if (!v) left.push({ name: p.f.name, reason: "ما إلو فيديو بنفس الاسم" });
    else ready.push({ key, parsed: p.p, pack: p.f, video: v.f });
  }
  for (const [key, v] of videos) if (!packs.has(key) && !known.has(key)) left.push({ name: v.f.name, reason: "ما إلو ملف مضغوط بنفس الاسم" });
  ready.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { ready, left };
}

export interface ZipEntry {
  name: string;
  /** the size after unzipping, as the archive says it (never trusted alone: the reader counts the bytes it really reads) */
  size: number;
}

export interface EntryPlan {
  /** the entries to read, in order */
  read: string[];
  skipped: { name: string; reason: string }[];
  /** the whole package is refused (too many entries, a path that escapes, a size that does not fit) */
  refused: string | null;
}

/** Which entries of a package may be read: text files of the allowed kinds, by plain names (no path that goes up or starts at the root), inside the size limits. Pictures and everything else are left unread. */
export function planEntries(entries: readonly ZipEntry[], cfg: IntakeConfig = DEFAULT_INTAKE): EntryPlan {
  if (entries.length > cfg.maxEntries) return { read: [], skipped: [], refused: "الملف المضغوط فيه ملفات كتير" };
  const read: string[] = [];
  const skipped: EntryPlan["skipped"] = [];
  let total = 0;
  for (const e of entries) {
    const n = String(e.name);
    if (n.startsWith("/") || n.includes("\\") || n.split("/").some((s) => s === "..") || n.includes("\0")) return { read: [], skipped: [], refused: "الملف المضغوط فيه مسار مش آمن" };
    if (n.endsWith("/")) continue;
    const dot = n.lastIndexOf(".");
    const ext = dot > 0 ? n.slice(dot).toLowerCase() : "";
    if (!cfg.textExtensions.includes(ext)) {
      skipped.push({ name: n.slice(0, 200), reason: "مش ملف نص (الصور وغيرها ما بتنقرا)" });
      continue;
    }
    if (!Number.isSafeInteger(e.size) || e.size < 0 || e.size > cfg.maxTextBytes) {
      skipped.push({ name: n.slice(0, 200), reason: "حجم الملف أكبر من الحد" });
      continue;
    }
    total += e.size;
    if (total > cfg.maxTotalTextBytes) return { read: [], skipped: [], refused: "حجم النصوص بالملف المضغوط أكبر من الحد" };
    read.push(n);
  }
  return { read, skipped, refused: null };
}

export type TextResult = { ok: true; text: string } | { ok: false; reason: string };

/** Joins the texts of a package into the script text to keep: control characters out, blank runs shortened, and the whole thing refused if it looks like it holds a customer (a phone, an email, a key). Nothing is kept partly. */
export function cleanScript(parts: readonly { name: string; text: string }[]): TextResult {
  const joined = parts
    .filter((p) => typeof p.text === "string" && p.text.trim() !== "")
    .map((p) => `# ${p.name}\n${p.text}`)
    .join("\n\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!joined) return { ok: false, reason: "ما في نص بالملف المضغوط" };
  const refusal = refuseIfPrivate(joined);
  if (refusal) return { ok: false, reason: refusal };
  return { ok: true, text: joined };
}

/** A video of the Shabab must be tied to the card of their task; Muse's and the test's need none. The reader marks a Shabab video with no card «بلا بطاقة» for the owner; it is never refused for it. */
export const needsCard = (maker: Maker): boolean => maker === "shabab";
