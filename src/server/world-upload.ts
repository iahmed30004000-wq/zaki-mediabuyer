/**
 * LANE W5-upload-api — keeps an uploaded picture in the site's storage and reads it back.
 * The type is decided by the first bytes (never by what the browser says it is), the size is capped, and the name is the picture's own hash,
 * so the same picture is stored once and no name from outside ever reaches the disk.
 * Folder: `<STORAGE_DIR or .data/creatives>/world` — the same storage convention as the creatives (no new setting).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const MAX_WORLD_IMAGE_BYTES = 1024 * 1024;
export type WorldImageExt = "png" | "webp";

export const WORLD_IMAGE_TYPES: Record<WorldImageExt, string> = { png: "image/png", webp: "image/webp" };
/** a stored name: lowercase letters, digits, `_` `-`, then `.png` or `.webp` — nothing else can name a file */
export const WORLD_FILE_RE = /^[a-z0-9_-]+\.(png|webp)$/;

export const worldFilesDir = () => path.join(process.env.STORAGE_DIR || path.join(process.cwd(), ".data", "creatives"), "world");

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

export async function saveWorldImage(bytes: Uint8Array): Promise<{ id: string; ext: WorldImageExt } | { error: string }> {
  const checked = checkWorldImage(bytes);
  if ("error" in checked) return checked;
  const id = imageId(bytes);
  const dir = worldFilesDir();
  const dest = path.join(dir, `${id}.${checked.ext}`);
  const tmp = path.join(dir, `${randomUUID()}.part`);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(tmp, bytes);
    await rename(tmp, dest);
  } catch {
    await rm(tmp, { force: true });
    return { error: "ما قدرت أحفظ الصورة — جرّب كمان مرة" };
  }
  return { id, ext: checked.ext };
}

/** `name` is the whole file name (`<id>.png`). null when the name is not valid or there is no such file. */
export async function readWorldImage(name: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  const p = parseFileName(name);
  if (!p) return null;
  try {
    const bytes = await readFile(path.join(worldFilesDir(), `${p.id}.${p.ext}`));
    return { bytes, type: WORLD_IMAGE_TYPES[p.ext] };
  } catch {
    return null;
  }
}
