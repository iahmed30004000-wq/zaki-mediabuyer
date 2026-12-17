/**
 * THE BANK'S INTAKE (B3 · owner's order 16/12) — pure. What the site does with the files in the Drive folder «كل الفيديوهات»: read a file's NAME, pair a package with its video, decide which entries of a package may be read,
 * and clean the script text. Nothing here reads Drive, unzips, touches a database or a clock; the reader (a later step) calls these. The site only READS the folder; the AI that moves and names the files lives outside.
 *
 * The name: PRODUCT_NUMBER_DAY_MAKER (product code · the video's number · the day YYYYMMDD or YYYY-MM-DD · who made it: the tag of Muse, of the Shabab, or the test marker), e.g. `KAMAAEYE_V183_20261216_MUSE`.
 * A name is never twice. The tags, the test marker and the limits are the owner's settings (`bank.intake`), with his starting values below; no rule is written in the reader.
 * The text is script and detailed scenario ONLY: no pictures, and nothing that looks like a customer (a phone, an email, a key) is ever kept.
 */
import { parseFolderMakers } from "./bank-link";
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
  /** the biggest package (compressed, as listed) the reader may even download */
  maxPackBytes: number;
  /** the Drive folder «كل الفيديوهات» the site reads (empty = not typed: nothing is read) */
  folderId: string;
  /** the country the videos of that folder are for (2 letters), empty = no country on entry */
  country: string;
  /** how many packages one press of «اقرا هلق» takes */
  maxPerRun: number;
  /** the owner's FINAL-videos folders (D347: one folder per product inside, the videos named PRODUCT-YYMMDD-M13): read by their own button, never by the package reader */
  finalsFolders: string[];
  /** how often the worker walks those folders by itself, in minutes (the owner's number, in the settings) */
  finalsEveryMin: number;
  /** D369: who made the videos of each typed final-videos folder (folder id → maker): the letter in a file's name still wins; a folder not here leaves the maker unknown */
  finalsMakers: Record<string, Maker>;
  /** D369: how often the worker moves the videos' states by the real ads by itself, in minutes (the owner's number; the button stays) */
  statesEveryMin: number;
}

/** The owner's starting values (his word 16/12: all editable; these are the defaults). */
export const DEFAULT_INTAKE: Readonly<IntakeConfig> = Object.freeze({
  tags: Object.freeze({ muse: "MUSE", shabab: "SHABAB", test: "TEST" }),
  textExtensions: Object.freeze([".txt", ".md", ".json"]) as unknown as string[],
  videoExtensions: Object.freeze([".mp4", ".mov", ".webm"]) as unknown as string[],
  maxEntries: 200,
  maxTextBytes: 500_000,
  maxTotalTextBytes: 2_000_000,
  maxPackBytes: 50_000_000,
  folderId: "",
  country: "",
  maxPerRun: 20,
  finalsFolders: Object.freeze([]) as unknown as string[],
  finalsEveryMin: 10,
  finalsMakers: Object.freeze({}) as unknown as Record<string, Maker>,
  statesEveryMin: 30,
});

/** a fresh copy every time, so nobody can change the defaults for the whole process */
const fresh = (): IntakeConfig => ({ ...DEFAULT_INTAKE, tags: { ...DEFAULT_INTAKE.tags }, textExtensions: [...DEFAULT_INTAKE.textExtensions], videoExtensions: [...DEFAULT_INTAKE.videoExtensions], finalsFolders: [], finalsMakers: {} });

const TAG = /^[A-Z0-9]{2,12}$/;
const EXT = /^\.[a-z0-9]{1,8}$/;
/** kinds a text list may never hold: a picture, a page, an archive, a document package, a video, a sound, a program */
export const NOT_TEXT: ReadonlySet<string> = new Set([".zip", ".rar", ".7z", ".gz", ".tar", ".png", ".jpg", ".jpeg", ".jpe", ".jfif", ".gif", ".webp", ".avif", ".bmp", ".tif", ".tiff", ".heic", ".jp2", ".jxl", ".psd", ".tga", ".raw", ".eps", ".svg", ".ico", ".html", ".htm", ".pdf", ".docx", ".xlsx", ".pptx", ".mp4", ".mov", ".webm", ".avi", ".mkv", ".m4v", ".mp3", ".wav", ".exe", ".js"]);
/** the only kinds that count as a video of the bank */
export const VIDEO_KINDS: ReadonlySet<string> = new Set([".mp4", ".mov", ".webm", ".avi", ".mkv", ".m4v"]);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;

/** The saved config, read safely: a part that does not hold is the owner's default, never a guess. Two makers may not share a tag (the second goes back to its default; if that clashes too, the whole tag list is the default). */
export function parseIntakeConfig(input: unknown): IntakeConfig {
  const out = fresh();
  if (!isObj(input)) return out;
  // own properties only: a polluted Object.prototype never reaches the settings
  const raw = Object.assign(Object.create(null), input) as Record<string, unknown>;
  if (isObj(raw.tags)) {
    const tags = { ...DEFAULT_INTAKE.tags };
    for (const m of MAKERS) {
      const t = raw.tags[m];
      if (typeof t === "string" && TAG.test(t.toUpperCase())) tags[m] = t.toUpperCase();
    }
    if (new Set(Object.values(tags)).size === MAKERS.length) out.tags = tags;
  }
  const exts = (v: unknown, fallback: readonly string[]) => (Array.isArray(v) && v.length > 0 && v.length <= 12 && v.every((e) => typeof e === "string" && EXT.test(e.toLowerCase())) ? [...new Set(v.map((e: string) => e.toLowerCase()))] : [...fallback]);
  const askedVideo = exts(raw.videoExtensions, DEFAULT_INTAKE.videoExtensions);
  out.videoExtensions = askedVideo.every((e) => VIDEO_KINDS.has(e)) ? askedVideo : [...DEFAULT_INTAKE.videoExtensions];
  // a text kind is never the package itself or a video
  const asked = exts(raw.textExtensions, DEFAULT_INTAKE.textExtensions);
  // the «no pictures» rule is a safety rule: a list that holds a picture, page, archive or video kind is dropped whole
  out.textExtensions = asked.some((e) => NOT_TEXT.has(e) || out.videoExtensions.includes(e)) ? [...DEFAULT_INTAKE.textExtensions] : asked;
  if (out.textExtensions.length === 0) out.textExtensions = [...DEFAULT_INTAKE.textExtensions];
  if (int(raw.maxPackBytes, 1_000_000, 100_000_000)) out.maxPackBytes = raw.maxPackBytes;
  if (int(raw.maxPerRun, 1, 100)) out.maxPerRun = raw.maxPerRun;
  if (typeof raw.folderId === "string" && /^[A-Za-z0-9_-]{10,100}$/.test(raw.folderId.trim())) out.folderId = raw.folderId.trim();
  if (typeof raw.country === "string" && /^[A-Za-z]{2}$/.test(raw.country.trim())) out.country = raw.country.trim().toUpperCase();
  if (Array.isArray(raw.finalsFolders)) out.finalsFolders = [...new Set(raw.finalsFolders.filter((v): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{10,100}$/.test(v.trim())).map((v) => v.trim()))].slice(0, 6);
  if (int(raw.finalsEveryMin, 5, 180)) out.finalsEveryMin = raw.finalsEveryMin;
  if (int(raw.statesEveryMin, 10, 1440)) out.statesEveryMin = raw.statesEveryMin;
  out.finalsMakers = parseFolderMakers(raw.finalsMakers);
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
  /** the video's number in one spelling: V + the digits without leading zeros (V183) */
  number: string;
  /** YYYY-MM-DD */
  dayTag: string;
  maker: Maker;
  /** the extension with its dot, lower case, "" when none */
  ext: string;
}

export type NameResult = { ok: true; value: ParsedName } | { ok: false; reason: string };

/** ASCII-only upper casing (the built-in one folds some letters from other alphabets into ASCII) */
const upper = (v: string): string => v.replace(/[a-z]/g, (c) => c.toUpperCase());
const PRODUCT = /^[A-Z][A-Z0-9]{1,39}$/;
const NUMBER = /^V?[0-9]{1,6}$/;

function dayOf(token: string): string | null {
  const m = /^(\d{4})(-?)(\d{2})\2(\d{2})$/.exec(token);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[3]), Number(m[4])];
  if (mo < 1 || mo > 12 || d < 1) return null;
  const dim = [31, y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  if (d > dim || y < 2020 || y > 2100) return null;
  return `${m[1]}-${m[3]}-${m[4]}`;
}

/** Reads a file name by the rule. Anything that does not hold says why, in words for the screen; nothing is guessed. */
export function parseVideoName(fileName: string, cfg: IntakeConfig = DEFAULT_INTAKE): NameResult {
  if (typeof fileName !== "string" || fileName.length === 0 || fileName.length > 200) return { ok: false, reason: "اسم الملف مش صالح" };
  if (/[\\/\0]/.test(fileName)) return { ok: false, reason: "اسم الملف فيه مسار" };
  // ASCII only: a look-alike letter (a dotless i, a long s…) never folds into a real tag or product
  if (!/^[\x20-\x7E]+$/.test(fileName)) return { ok: false, reason: "الاسم لازم يكون بحروف وأرقام إنجليزية بس" };
  const dot = fileName.lastIndexOf(".");
  const ext = dot > 0 ? fileName.slice(dot).toLowerCase() : "";
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const parts = base.split("_");
  // exactly four parts: product · number · day · maker (an underscore inside the product code is not allowed)
  if (parts.length !== 4) return { ok: false, reason: "الاسم لازم يكون: المنتج_الرقم_التاريخ_الصانع" };
  const tag = upper(parts[parts.length - 1]!);
  const maker = MAKERS.find((m) => cfg.tags[m] === tag);
  if (!maker) return { ok: false, reason: "علامة الصانع بآخر الاسم مش معروفة" };
  const dayTag = dayOf(parts[parts.length - 2]!);
  if (!dayTag) return { ok: false, reason: "التاريخ بالاسم مش صحيح" };
  const rawNumber = upper(parts[parts.length - 3]!);
  if (!NUMBER.test(rawNumber)) return { ok: false, reason: "رقم الفيديو بالاسم مش صحيح" };
  // V183 · 183 · V0183 are one number: the name is never twice by a spelling trick
  const digits = rawNumber.replace(/^V/, "").replace(/^0+(?=\d)/, "");
  const number = `V${digits}`;
  const product = upper(parts[0]!);
  if (!PRODUCT.test(product)) return { ok: false, reason: "رمز المنتج بالاسم مش صحيح" };
  return { ok: true, value: { base, product, number, dayTag, maker, ext } };
}

/** The key that makes a name never twice: the same four parts as the table's unique index. */
export const nameKey = (p: Pick<ParsedName, "product" | "number" | "dayTag" | "maker">): string => `${p.product}|${p.number}|${p.dayTag}|${p.maker}`;

export interface ListedFile {
  /** the file's id on Drive (opaque) */
  id: string;
  name: string;
  /** a link the owner can open (kept only if it is a Drive or Docs address) */
  url?: string | null;
  /** its size in bytes as Drive lists it, when known */
  size?: number | null;
}

const SAFE_URL = /^https:\/\/(drive|docs)\.google\.com\/[^\s]*$/;

const cleanFile = (f: ListedFile): ListedFile => ({ id: f.id, name: f.name, url: typeof f.url === "string" && SAFE_URL.test(f.url) ? f.url : null, size: typeof f.size === "number" && Number.isSafeInteger(f.size) && f.size >= 0 ? f.size : null });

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
  // a name that shows twice is ambiguous: both copies are left (the winner would depend on the order Drive lists them)
  const twice = new Set<string>();
  for (const f of files) {
    const r = parseVideoName(f.name, cfg);
    if (!r.ok) {
      left.push({ name: String(f.name).slice(0, 200), reason: r.reason });
      continue;
    }
    const key = nameKey(r.value);
    if (r.value.ext === ".zip") {
      if (typeof f.size === "number" && !(f.size <= cfg.maxPackBytes)) left.push({ name: f.name, reason: "الملف المضغوط أكبر من الحد" });
      else if (packs.has(key)) { twice.add(`z|${key}`); left.push({ name: f.name, reason: "الاسم مكرر بالمجلد" }); }
      else packs.set(key, { f, p: r.value });
    } else if (cfg.videoExtensions.includes(r.value.ext)) {
      if (videos.has(key)) { twice.add(`v|${key}`); left.push({ name: f.name, reason: "الاسم مكرر بالمجلد" }); }
      else videos.set(key, { f, p: r.value });
    } else left.push({ name: f.name, reason: "نوع الملف مش مقبول (ملف مضغوط أو فيديو بس)" });
  }
  const ready: Package[] = [];
  for (const [key, p] of packs) {
    if (known.has(key)) continue;
    if (twice.has(`z|${key}`) || twice.has(`v|${key}`)) { left.push({ name: p.f.name, reason: "الاسم مكرر بالمجلد" }); continue; }
    const v = videos.get(key);
    if (!v) left.push({ name: p.f.name, reason: "ما إلو فيديو بنفس الاسم" });
    else ready.push({ key, parsed: p.p, pack: cleanFile(p.f), video: cleanFile(v.f) });
  }
  for (const [key, v] of videos) if (!packs.has(key) && !known.has(key) && !twice.has(`v|${key}`)) left.push({ name: v.f.name, reason: "ما إلو ملف مضغوط بنفس الاسم" });
  ready.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { ready, left };
}

export interface ZipEntry {
  name: string;
  /** the size after unzipping, as the archive says it (never trusted alone: `byteBudget` counts the bytes really read) */
  size: number;
  /** an entry the archive marks encrypted, a link to somewhere else, or packed with a method the reader does not know is never read */
  encrypted?: boolean;
  symlink?: boolean;
  unsupported?: boolean;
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
  const seen = new Set<string>();
  for (const e of entries) {
    const n = String(e.name);
    if (n.startsWith("/") || /^[A-Za-z]:/.test(n) || n.includes("\\") || n.includes("\u2215") || n.includes("\uFF0F") || n.split("/").some((s, i, a) => s.replace(/[ .]+$/, "") === "" && !(i === a.length - 1 && s === "")) || /[\u0000-\u001F\u007F-\u009F]/.test(n)) return { read: [], skipped: [], refused: "الملف المضغوط فيه مسار مش آمن" };
    if (n.endsWith("/")) continue;
    const lower = n.toLowerCase();
    // the same name twice (or by case alone) could make the reader take the entry that was never checked
    if (seen.has(lower)) return { read: [], skipped: [], refused: "الملف المضغوط فيه اسم مكرر" };
    seen.add(lower);
    if (n.length > 200 || /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/.test(n)) {
      skipped.push({ name: n.slice(0, 80), reason: "اسم الملف مش صالح" });
      continue;
    }
    if (n.startsWith("__MACOSX/") || (n.split("/").pop() ?? "").startsWith("._")) continue;
    if (e.encrypted || e.symlink || e.unsupported) {
      skipped.push({ name: n.slice(0, 200), reason: "ملف مشفّر أو رابط أو ضغط مش معروف" });
      continue;
    }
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
  return { read: read.sort(), skipped, refused: null };
}

/**
 * Counts the bytes the reader REALLY gets while it inflates, entry by entry: the archive's declared sizes can lie. `take(n)` is called with each chunk's length; it says false as soon as one entry passes `maxTextBytes`
 * or all of them pass `maxTotalTextBytes`, and the reader stops at once. `end(declared)` closes an entry and says false when its real size is not the declared one.
 */
export function byteBudget(cfg: IntakeConfig = DEFAULT_INTAKE): { take: (n: number) => boolean; end: (declared: number) => boolean } {
  let entry = 0;
  let total = 0;
  return {
    take(n) {
      if (!Number.isSafeInteger(n) || n < 0) return false;
      entry += n;
      total += n;
      return entry <= cfg.maxTextBytes && total <= cfg.maxTotalTextBytes;
    },
    end(declared) {
      const same = entry === declared;
      entry = 0;
      return same;
    },
  };
}

export type TextResult = { ok: true; text: string } | { ok: false; reason: string };

// invisible characters and control characters that could split a phone number or hide one from the privacy net
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/**
 * Joins the texts of a package into the script text to keep. The text is cleaned BEFORE the privacy net looks at it: normalised (full-width digits become plain digits), invisible and control characters out, blank runs shortened.
 * A text longer than `maxTotalTextBytes` is refused before anything is matched on it, and a text that looks like it holds a customer (a phone, an email, a key) is refused whole. Nothing is kept partly.
 */
export function cleanScript(parts: readonly { name: string; text: string }[], cfg: IntakeConfig = DEFAULT_INTAKE): TextResult {
  const given = parts.filter((p) => typeof p.text === "string");
  if (given.some((p) => p.text.length > cfg.maxTextBytes) || given.reduce((n, p) => n + p.text.length, 0) > cfg.maxTotalTextBytes) return { ok: false, reason: "النص أكبر من الحد" };
  const clean = (t: string) => t.normalize("NFKC").replace(INVISIBLE, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const used = given
    .map((p) => ({ name: String(p.name).normalize("NFKC").replace(INVISIBLE, "").replace(/\s+/g, " ").trim().slice(0, 200), text: clean(p.text) }))
    .filter((p) => p.text !== "");
  if (used.length === 0) return { ok: false, reason: "ما في نص بالملف المضغوط" };
  const joined = used.map((p) => `# ${p.name}\n${p.text}`).join("\n\n");
  const refusal = refuseIfPrivate(joined) ?? (phoneShaped(joined) ? "النص فيه رقم شبه رقم هاتف" : null);
  if (refusal) return { ok: false, reason: refusal };
  return { ok: true, text: joined };
}

/** a run of eight or more digits across the separators people put inside a phone (space . - / _ and brackets); a plain date (2026-12-16) is not one */
function phoneShaped(text: string): boolean {
  const withoutDates = text.replace(/\b\d{4}[-/.]\d{2}[-/.]\d{2}\b/g, " ");
  for (const m of withoutDates.matchAll(/\+?\d[\d\s().\-/_]{6,}\d/g)) if (m[0].replace(/\D/g, "").length >= 8) return true;
  return false;
}

/** A video of the Shabab must be tied to the card of their task; Muse's and the test's need none. The reader marks a Shabab video with no card «بلا بطاقة» for the owner; it is never refused for it. */
export const needsCard = (maker: Maker): boolean => maker === "shabab";
