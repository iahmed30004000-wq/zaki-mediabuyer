/**
 * LANE W5-upload-api — keeps an uploaded picture in the site's DATABASE (`WorldImage`) and reads it back, so a new deploy never loses it.
 * The type is decided by the first bytes (never by what the browser says it is), the size is capped, and the name is the picture's own hash,
 * so the same picture is stored once and no name from outside ever reaches a disk or a query.
 * The OLD place (files under `<STORAGE_DIR or .data/creatives>/world`) is only read now: a picture found there is copied into the database the first time it is asked for,
 * and `migrateWorldFilesToDb` copies the whole folder. Nothing in the old folder is ever deleted.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";

/** what a browser may send (and what an old file may weigh) */
export const MAX_WORLD_IMAGE_BYTES = 1024 * 1024;
/** what is KEPT in the database for one new picture (the client sends WebP at 512 px high, typically < 100 KB) */
export const MAX_STORED_WORLD_IMAGE_BYTES = 400 * 1024;
/** how many pictures the database may hold, so it cannot be filled */
export const MAX_WORLD_IMAGES = 200;
export type WorldImageExt = "png" | "webp";

export const WORLD_IMAGE_TYPES: Record<WorldImageExt, string> = { png: "image/png", webp: "image/webp" };
/** a stored name: lowercase letters, digits, `_` `-`, then `.png` or `.webp` — nothing else can name a picture */
export const WORLD_FILE_RE = /^[a-z0-9_-]+\.(png|webp)$/;

/** The OLD folder (read only now). Same convention the creatives use. */
export const legacyWorldFilesDir = () => path.join(process.env.STORAGE_DIR || path.join(process.cwd(), ".data", "creatives"), "world");

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** What the first bytes say the file is: PNG or WebP, else null (JPEG, GIF, SVG, anything else is not accepted). */
export function sniffImage(b: Uint8Array): WorldImageExt | null {
  if (b.length >= 8 && PNG.every((v, i) => b[i] === v)) return "png";
  const tag = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b.length >= 12 && tag(0, "RIFF") && tag(8, "WEBP")) return "webp";
  return null;
}

/** Checks a file's bytes: not empty, ≤ 1 MB, PNG or WebP by its first bytes. A plain Arabic sentence when it is not. */
export function checkWorldImage(b: Uint8Array): { ext: WorldImageExt } | { error: string } {
  if (b.length === 0) return { error: "الملف فاضي" };
  if (b.length > MAX_WORLD_IMAGE_BYTES) return { error: "الصورة أكبر من ميغا — صغّرها وجرّب" };
  const ext = sniffImage(b);
  if (!ext) return { error: "الصورة لازم تكون PNG أو WebP" };
  return { ext };
}

/** The name an image gets: the first 16 characters of its sha256. */
export const imageId = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 16);

/** `abc.png` → its parts, or null when it is not a name this site gives (no slash, no dots before the end, no capitals). */
export function parseFileName(name: unknown): { id: string; ext: WorldImageExt } | null {
  if (typeof name !== "string" || name.length > 80 || !WORLD_FILE_RE.test(name)) return null;
  const dot = name.lastIndexOf(".");
  return { id: name.slice(0, dot), ext: name.slice(dot + 1) as WorldImageExt };
}

export const SAVE_FAILED = "ما قدرت أحفظ الصورة — جرّب كمان مرة";
export const TOO_BIG_STORED = "الصورة لسا كبيرة بعد التصغير — جرّب صورة أبسط";
export const TOO_MANY = `وصلت للحد الأقصى من الصور (${MAX_WORLD_IMAGES}). استعمل وحدة من الصور الموجودة.`;

const isUniqueClash = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: unknown }).code === "P2002";

/** Puts a checked picture in the database under its name; false when the database refused it. Same name already there → nothing changes. */
async function insertImage(id: string, ext: WorldImageExt, bytes: Uint8Array): Promise<boolean> {
  try {
    await db.worldImage.create({ data: { id, ext, mime: WORLD_IMAGE_TYPES[ext], bytes: Buffer.from(bytes), size: bytes.length } });
    return true;
  } catch (e) {
    return isUniqueClash(e);
  }
}

/** Keeps one picture in the database. The same bytes give the same id (and nothing new is stored). Refuses with a plain sentence: wrong type, too big, or the database is full. */
export async function saveWorldImage(bytes: Uint8Array): Promise<{ id: string; ext: WorldImageExt } | { error: string }> {
  const checked = checkWorldImage(bytes);
  if ("error" in checked) return checked;
  if (bytes.length > MAX_STORED_WORLD_IMAGE_BYTES) return { error: TOO_BIG_STORED };
  const id = imageId(bytes);
  try {
    const have = await db.worldImage.findUnique({ where: { id }, select: { id: true, ext: true } });
    if (have) return { id, ext: have.ext as WorldImageExt };
    if ((await db.worldImage.count()) >= MAX_WORLD_IMAGES) return { error: TOO_MANY };
    if (!(await insertImage(id, checked.ext, bytes))) return { error: SAVE_FAILED };
  } catch {
    return { error: SAVE_FAILED };
  }
  return { id, ext: checked.ext };
}

/** One picture of the OLD folder, or null (no such file, a bad name, a file that is not a PNG/WebP). Read only. */
export async function readLegacyWorldFile(name: string): Promise<{ bytes: Uint8Array; ext: WorldImageExt } | null> {
  const p = parseFileName(name);
  if (!p) return null;
  try {
    const bytes = await readFile(path.join(legacyWorldFilesDir(), `${p.id}.${p.ext}`));
    if (bytes.length === 0 || bytes.length > MAX_WORLD_IMAGE_BYTES || sniffImage(bytes) !== p.ext) return null;
    return { bytes, ext: p.ext };
  } catch {
    return null;
  }
}

/** `name` is the whole file name (`<id>.png`). The database first; a miss looks in the old folder and, if it is there, copies it into the database and serves it. null when the name is not valid or there is no such picture. */
export async function readWorldImage(name: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const p = parseFileName(name);
  if (!p) return null;
  try {
    const row = await db.worldImage.findUnique({ where: { id: p.id } });
    if (row && row.ext === p.ext) return { bytes: row.bytes, type: row.mime };
  } catch {
    // the database could not answer: the old folder may still have it
  }
  const old = await readLegacyWorldFile(name);
  if (!old) return null;
  await insertImage(p.id, old.ext, old.bytes).catch(() => false);
  return { bytes: old.bytes, type: WORLD_IMAGE_TYPES[old.ext] };
}

/** Copies every picture of the old folder that the database does not have yet. Keeps their names (the saved addresses must keep working); never deletes a file; one bad file does not stop the rest. */
export async function migrateWorldFilesToDb(): Promise<{ copied: number; skipped: number }> {
  let names: string[];
  try {
    names = (await readdir(legacyWorldFilesDir())).filter((n) => WORLD_FILE_RE.test(n));
  } catch {
    return { copied: 0, skipped: 0 };
  }
  if (names.length === 0) return { copied: 0, skipped: 0 };
  const have = new Set((await db.worldImage.findMany({ select: { id: true } })).map((r) => r.id));
  let copied = 0;
  let skipped = 0;
  for (const name of names) {
    const p = parseFileName(name);
    if (!p || have.has(p.id)) {
      skipped++;
      continue;
    }
    const old = await readLegacyWorldFile(name);
    if (old && (await insertImage(p.id, old.ext, old.bytes).catch(() => false))) copied++;
    else skipped++;
  }
  return { copied, skipped };
}

const g = globalThis as unknown as { __worldFilesMigrated?: boolean };

/** Fire-and-forget: runs `migrateWorldFilesToDb` at most once per process. Never throws, never makes a request wait or fail. */
export function migrateWorldFilesOnce(): void {
  if (g.__worldFilesMigrated) return;
  g.__worldFilesMigrated = true;
  void migrateWorldFilesToDb().catch(() => undefined);
}
