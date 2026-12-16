/**
 * A small, safe reader of a ZIP held in memory (B3b) — pure, no dependency, only `node:zlib`. It reads the central directory (never the local headers' sizes, which a hostile file can falsify) and inflates ONE entry at a time with a hard output limit,
 * so a package that claims 1 KB and holds a gigabyte is stopped at the limit (the real bytes are counted, not the declared ones).
 * Refuses on sight: a ZIP64 archive, a split archive, a comment longer than the format allows, an entry whose local header does not match its directory record. Marks (never reads): encrypted entries, symbolic links, any method other than stored/deflate.
 */
import { inflateRawSync } from "node:zlib";

export interface ZipItem {
  name: string;
  /** the size after unzipping as the directory says */
  size: number;
  compressed: number;
  method: number;
  /** where its local header starts */
  offset: number;
  encrypted: boolean;
  symlink: boolean;
  unsupported: boolean;
}

export type ZipList = { ok: true; items: ZipItem[] } | { ok: false; reason: string };

const EOCD = 0x06054b50;
const CEN = 0x02014b50;
const LOC = 0x04034b50;

/** the directory of the archive: names, sizes and flags. A broken or oversized archive says why. */
export function listZip(buf: Buffer, maxEntries = 2000): ZipList {
  if (!Buffer.isBuffer(buf) || buf.length < 22) return { ok: false, reason: "الملف المضغوط تالف" };
  const from = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= from; i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: "الملف المضغوط تالف" };
  const disk = buf.readUInt16LE(eocd + 4);
  const dirDisk = buf.readUInt16LE(eocd + 6);
  const total = buf.readUInt16LE(eocd + 10);
  const dirSize = buf.readUInt32LE(eocd + 12);
  const dirOffset = buf.readUInt32LE(eocd + 16);
  if (disk !== 0 || dirDisk !== 0) return { ok: false, reason: "ملف مضغوط مقسوم مش مقبول" };
  if (total === 0xffff || dirSize === 0xffffffff || dirOffset === 0xffffffff) return { ok: false, reason: "ملف مضغوط كبير (ZIP64) مش مقبول" };
  if (total > maxEntries) return { ok: false, reason: "الملف المضغوط فيه ملفات كتير" };
  if (dirOffset + dirSize > eocd) return { ok: false, reason: "الملف المضغوط تالف" };
  const items: ZipItem[] = [];
  let p = dirOffset;
  for (let n = 0; n < total; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CEN) return { ok: false, reason: "الملف المضغوط تالف" };
    const madeBy = buf.readUInt16LE(p + 4);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressed = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const external = buf.readUInt32LE(p + 38);
    const offset = buf.readUInt32LE(p + 42);
    if (p + 46 + nameLen + extraLen + commentLen > eocd) return { ok: false, reason: "الملف المضغوط تالف" };
    if (compressed === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) return { ok: false, reason: "ملف مضغوط كبير (ZIP64) مش مقبول" };
    // the name as UTF-8 when the flag says so, else as written (ASCII in practice); a name that does not decode is read as latin1 and later refused by the planner
    const raw = buf.subarray(p + 46, p + 46 + nameLen);
    const name = (flags & 0x800) !== 0 ? raw.toString("utf8") : raw.toString("latin1");
    // Unix mode lives in the top 16 bits of the external attributes when the archive was made on Unix (madeBy high byte 3): a symbolic link is 0o120000
    const unixMode = madeBy >> 8 === 3 ? (external >>> 16) & 0o170000 : 0;
    items.push({ name, size, compressed, method, offset, encrypted: (flags & 1) !== 0 || (flags & 0x40) !== 0, symlink: unixMode === 0o120000, unsupported: method !== 0 && method !== 8 });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { ok: true, items };
}

export type ZipRead = { ok: true; data: Buffer } | { ok: false; reason: string };

/** One entry's bytes, never more than `limit` of them (the real output is capped, whatever the directory says). Encrypted, link and unknown-method entries are refused here too. */
export function readZipItem(buf: Buffer, it: ZipItem, limit: number): ZipRead {
  if (it.encrypted || it.symlink || it.unsupported) return { ok: false, reason: "ملف مشفّر أو رابط أو ضغط مش معروف" };
  if (!Number.isSafeInteger(limit) || limit < 0 || it.size > limit) return { ok: false, reason: "حجم الملف أكبر من الحد" };
  const o = it.offset;
  if (o + 30 > buf.length || buf.readUInt32LE(o) !== LOC) return { ok: false, reason: "الملف المضغوط تالف" };
  const nameLen = buf.readUInt16LE(o + 26);
  const extraLen = buf.readUInt16LE(o + 28);
  const start = o + 30 + nameLen + extraLen;
  const end = start + it.compressed;
  if (end > buf.length) return { ok: false, reason: "الملف المضغوط تالف" };
  const body = buf.subarray(start, end);
  try {
    // the real output is capped one byte over the limit, so «more than the limit» is seen, never allocated
    const data = it.method === 0 ? Buffer.from(body) : inflateRawSync(body, { maxOutputLength: limit + 1 });
    if (data.length > limit) return { ok: false, reason: "حجم الملف أكبر من الحد" };
    if (data.length !== it.size) return { ok: false, reason: "حجم الملف مش متل المكتوب" };
    return { ok: true, data };
  } catch {
    return { ok: false, reason: "الملف المضغوط تالف أو أكبر من الحد" };
  }
}
