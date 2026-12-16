/** A tiny ZIP writer for tests only (stored or deflate), so the reader is proven on real bytes. */
import { crc32, deflateRawSync } from "node:zlib";

export interface MadeEntry {
  name: string;
  data: Buffer | string;
  method?: 0 | 8;
  /** pretend the directory says another size (a lying archive) */
  lieSize?: number;
  flags?: number;
  unixMode?: number;
  /** do not set the UTF-8 flag (some tools write UTF-8 names that way) */
  noUtf8Flag?: boolean;
  /** a comment at the end of the archive */
}

export interface MakeOptions {
  comment?: Buffer;
  /** the number of entries the end record says (a lie) */
  totalSays?: number;
  /** the disk number the end record says */
  disk?: number;
}

export function makeZip(entries: MadeEntry[], opt: MakeOptions = {}): Buffer {
  const parts: Buffer[] = [];
  const dir: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const method = e.method ?? 8;
    const body = method === 8 ? deflateRawSync(raw) : raw;
    const name = Buffer.from(e.name, "utf8");
    const flags = (e.flags ?? 0) | (e.noUtf8Flag ? 0 : 0x800);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(e.unixMode ? (3 << 8) | 20 : 20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(flags, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(e.lieSize ?? raw.length, 24);
    cen.writeUInt16LE(name.length, 28);
    cen.writeUInt32LE(e.unixMode ? (e.unixMode << 16) >>> 0 : 0, 38);
    cen.writeUInt32LE(offset, 42);
    dir.push(cen, name);
    offset += 30 + name.length + body.length;
  }
  const dirBuf = Buffer.concat(dir);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(opt.disk ?? 0, 4);
  end.writeUInt16LE(opt.totalSays ?? entries.length, 8);
  end.writeUInt16LE(opt.totalSays ?? entries.length, 10);
  end.writeUInt32LE(dirBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(opt.comment?.length ?? 0, 20);
  return Buffer.concat([...parts, dirBuf, end, opt.comment ?? Buffer.alloc(0)]);
}
