/** B3b · the safe ZIP reader: the directory, one entry at a time, the real bytes counted. */
import { describe, expect, it } from "vitest";
import { listZip, readZipItem } from "@/core/zip-read";
import { makeZip } from "./helpers-zip";

const items = (z: Buffer) => {
  const l = listZip(z);
  if (!l.ok) throw new Error(l.reason);
  return l.items;
};

describe("the zip reader", () => {
  it("lists and reads stored and deflated entries (Arabic text included)", () => {
    const z = makeZip([{ name: "script.txt", data: "هوك: مرحبا", method: 8 }, { name: "scenes/shot1.md", data: "لقطة 1", method: 0 }]);
    const l = items(z);
    expect(l.map((i) => i.name)).toEqual(["script.txt", "scenes/shot1.md"]);
    const r = readZipItem(z, l[0]!, 1000);
    expect(r.ok && r.data.toString("utf8")).toBe("هوك: مرحبا");
    const r2 = readZipItem(z, l[1]!, 1000);
    expect(r2.ok && r2.data.toString("utf8")).toBe("لقطة 1");
  });
  it("a zip bomb is stopped by the real output, not the declared size", () => {
    const z = makeZip([{ name: "a.txt", data: Buffer.alloc(5_000_000, 65), lieSize: 10 }]);
    const it = items(z)[0]!;
    expect(it.size).toBe(10);
    const r = readZipItem(z, it, 1000);
    expect(r.ok).toBe(false);
  });
  it("an entry bigger than the limit by its directory is refused without being read", () => {
    const z = makeZip([{ name: "a.txt", data: Buffer.alloc(2000, 65) }]);
    expect(readZipItem(z, items(z)[0]!, 1000).ok).toBe(false);
    expect(readZipItem(z, items(z)[0]!, 2000).ok).toBe(true);
  });
  it("encrypted entries, links and other methods are marked and never read", () => {
    const z = makeZip([{ name: "e.txt", data: "x", flags: 1 }, { name: "l.txt", data: "x", unixMode: 0o120777 }, { name: "n.txt", data: "x", unixMode: 0o100644 }]);
    const [e, l, n] = items(z);
    expect([e!.encrypted, l!.symlink, n!.symlink, n!.encrypted]).toEqual([true, true, false, false]);
    expect(readZipItem(z, e!, 100).ok).toBe(false);
    expect(readZipItem(z, l!, 100).ok).toBe(false);
    expect(readZipItem(z, n!, 100).ok).toBe(true);
    const odd = { ...n!, method: 99, unsupported: true };
    expect(readZipItem(z, odd, 100).ok).toBe(false);
  });
  it("garbage, a truncated file, too many entries and a lying offset are refused", () => {
    expect(listZip(Buffer.from("not a zip at all, just text of some length")).ok).toBe(false);
    expect(listZip(Buffer.alloc(0)).ok).toBe(false);
    const z = makeZip([{ name: "a.txt", data: "hello" }]);
    expect(listZip(z.subarray(0, z.length - 5)).ok).toBe(false);
    expect(listZip(makeZip([{ name: "a.txt", data: "1" }, { name: "b.txt", data: "2" }]), 1).ok).toBe(false);
    const it = items(z)[0]!;
    expect(readZipItem(z, { ...it, offset: 5 }, 100).ok).toBe(false);
    expect(readZipItem(z, { ...it, offset: z.length + 10 }, 100).ok).toBe(false);
    expect(readZipItem(z, { ...it, compressed: 999999 }, 100).ok).toBe(false);
  });
  it("a size that does not match what came out is refused", () => {
    const z = makeZip([{ name: "a.txt", data: "hello world" }]);
    expect(readZipItem(z, { ...items(z)[0]!, size: 3 }, 100).ok).toBe(false);
  });
  it("an Arabic name without the UTF-8 flag is still read as Arabic; a name that is not text falls back and is left to the planner", () => {
    const z = makeZip([{ name: "سيناريو.txt", data: "x", noUtf8Flag: true }]);
    expect(items(z)[0]!.name).toBe("سيناريو.txt");
  });
  it("what the header claims is refused: a split archive, too many entries, a lying total, a fake end record inside the comment", () => {
    expect(listZip(makeZip([{ name: "a.txt", data: "1" }], { disk: 1 })).ok).toBe(false);
    expect(listZip(makeZip([{ name: "a.txt", data: "1" }], { totalSays: 2 })).ok).toBe(false);
    expect(listZip(makeZip([{ name: "a.txt", data: "1" }], { totalSays: 0xffff })).ok).toBe(false);
    // a comment that holds a complete end record of its own: the real one (whose comment reaches the end) is the one used
    const fake = Buffer.alloc(22);
    fake.writeUInt32LE(0x06054b50, 0);
    const z = makeZip([{ name: "a.txt", data: "1" }], { comment: fake });
    const l = listZip(z);
    expect(l.ok && l.items.map((i) => i.name)).toEqual(["a.txt"]);
    // an archive that does not end with its end record's comment is not read
    expect(listZip(Buffer.concat([makeZip([{ name: "a.txt", data: "1" }]), Buffer.from("junk")])).ok).toBe(false);
  });
  it("the local header must be the one the directory described", () => {
    const z = makeZip([{ name: "a.txt", data: "hello" }, { name: "b.txt", data: "world" }]);
    const [a, b] = items(z);
    expect(readZipItem(z, { ...a!, nameLen: 3 }, 100).ok).toBe(false);
    expect(readZipItem(z, { ...a!, name: "other.txt" }, 100).ok).toBe(false);
    // a body that runs into the directory is refused
    expect(readZipItem(z, { ...b!, dirOffset: b!.offset + 10 }, 100).ok).toBe(false);
    // a stored entry whose two sizes disagree is refused before it is copied
    const st = makeZip([{ name: "s.txt", data: "hello", method: 0 }]);
    expect(readZipItem(st, { ...items(st)[0]!, size: 2 }, 100).ok).toBe(false);
  });
});

