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
});
