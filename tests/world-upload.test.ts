import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// the pictures live in the database: a Map stands in for the `WorldImage` table (same calls the code makes)
type Row = { id: string; ext: string; mime: string; bytes: Buffer; size: number };
const h = vi.hoisted(() => ({ rows: new Map<string, unknown>(), broken: false }));
vi.mock("@/server/db", () => {
  const guard = () => {
    if (h.broken) throw new Error("db down");
  };
  const worldImage = {
    findUnique: async ({ where }: { where: { id: string } }) => (guard(), (h.rows.get(where.id) as Row | undefined) ?? null),
    findMany: async () => (guard(), [...h.rows.values()].map((r) => ({ id: (r as Row).id }))),
    count: async () => (guard(), h.rows.size),
    create: async ({ data }: { data: Row }) => {
      guard();
      if (h.rows.has(data.id)) throw Object.assign(new Error("unique"), { code: "P2002" });
      h.rows.set(data.id, { ...data });
      return data;
    },
  };
  return { db: { worldImage } };
});

import { MAX_STORED_WORLD_IMAGE_BYTES, MAX_WORLD_IMAGES, MAX_WORLD_IMAGE_BYTES, checkWorldImage, imageId, migrateWorldFilesToDb, parseFileName, readWorldImage, saveWorldImage, sniffImage } from "@/server/world-upload";
import { isWorldImage } from "@/core/world";

const png = (extra = 8) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Array.from({ length: extra }, (_, i) => i)]);
const webp = () => Uint8Array.from([...Buffer.from("RIFF"), 1, 0, 0, 0, ...Buffer.from("WEBP"), 0, 1, 2]);
const jpeg = () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

describe("sniffImage — by the first bytes, not by what it says it is", () => {
  it("PNG and WebP", () => {
    expect(sniffImage(png())).toBe("png");
    expect(sniffImage(webp())).toBe("webp");
  });
  it("everything else is nothing", () => {
    expect(sniffImage(jpeg())).toBeNull();
    expect(sniffImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImage(Buffer.from("GIF89a......"))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
    expect(sniffImage(Uint8Array.from([0x89, 0x50, 0x4e]))).toBeNull();
    // RIFF but a WAV, not a WebP
    expect(sniffImage(Uint8Array.from([...Buffer.from("RIFF"), 1, 0, 0, 0, ...Buffer.from("WAVE")]))).toBeNull();
  });
});

describe("checkWorldImage", () => {
  it("accepts a PNG and a WebP", () => {
    expect(checkWorldImage(png())).toEqual({ ext: "png" });
    expect(checkWorldImage(webp())).toEqual({ ext: "webp" });
  });
  it("refuses empty, too big and a wrong type with a sentence", () => {
    expect(checkWorldImage(new Uint8Array())).toHaveProperty("error");
    expect(checkWorldImage(jpeg())).toHaveProperty("error");
    const big = new Uint8Array(MAX_WORLD_IMAGE_BYTES + 1);
    big.set(png());
    expect(checkWorldImage(big)).toHaveProperty("error");
    const edge = new Uint8Array(MAX_WORLD_IMAGE_BYTES);
    edge.set(png());
    expect(checkWorldImage(edge)).toEqual({ ext: "png" });
  });
});

describe("the file names", () => {
  it("a good name", () => {
    expect(parseFileName("abc123_-x.png")).toEqual({ id: "abc123_-x", ext: "png" });
    expect(parseFileName("0f3a.webp")).toEqual({ id: "0f3a", ext: "webp" });
  });
  it("nothing else gets in", () => {
    for (const bad of ["", "a.jpg", "a.png.exe", "../a.png", "a/b.png", "..%2fa.png", "A.png", ".png", "a.PNG", "a b.png", "a.png\n", "a\\b.png", 5, null, undefined, "a".repeat(90) + ".png"]) expect(parseFileName(bad), String(bad)).toBeNull();
  });
  it("the name is the hash of the picture", () => {
    expect(imageId(png())).toMatch(/^[0-9a-f]{16}$/);
    expect(imageId(png())).toBe(imageId(png()));
    expect(imageId(png())).not.toBe(imageId(png(9)));
  });
});

describe("save and read back (the database, no disk)", () => {
  let dir = "";
  const before = process.env.STORAGE_DIR;
  beforeAll(async () => {
    // an old folder that does not exist at all: proves the picture survives a redeploy that wipes the disk
    dir = path.join(await mkdtemp(path.join(os.tmpdir(), "world-upload-")), "gone");
    process.env.STORAGE_DIR = dir;
  });
  afterAll(async () => {
    if (before === undefined) delete process.env.STORAGE_DIR;
    else process.env.STORAGE_DIR = before;
    await rm(path.dirname(dir), { recursive: true, force: true });
  });
  beforeEach(() => {
    h.rows.clear();
    h.broken = false;
  });

  it("stores by hash, reads back the same bytes with no disk folder, and the same picture is one row", async () => {
    const a = await saveWorldImage(png());
    const b = await saveWorldImage(png());
    expect(a).toEqual(b);
    if ("error" in a) throw new Error(a.error);
    expect(a.ext).toBe("png");
    expect(a.id).toBe(imageId(png()));
    expect(h.rows.size).toBe(1);
    const back = await readWorldImage(`${a.id}.png`);
    expect(back?.type).toBe("image/png");
    expect(Buffer.from(back!.bytes)).toEqual(Buffer.from(png()));
    await expect(readdir(dir)).rejects.toThrow(); // nothing was ever written to a disk
  });
  it("a WebP keeps its type, and the address it gets is one the site accepts", async () => {
    const a = await saveWorldImage(webp());
    if ("error" in a) throw new Error(a.error);
    expect((await readWorldImage(`${a.id}.webp`))?.type).toBe("image/webp");
    expect(isWorldImage(`/api/world/files/${a.id}.${a.ext}`)).toBe(true);
    // the wrong extension for that id is a miss
    expect(await readWorldImage(`${a.id}.png`)).toBeNull();
  });
  it("refuses a wrong file, an oversized input and a too-big stored picture, and stores nothing", async () => {
    expect(await saveWorldImage(jpeg())).toHaveProperty("error");
    const huge = new Uint8Array(MAX_WORLD_IMAGE_BYTES + 1);
    huge.set(png());
    expect(await saveWorldImage(huge)).toHaveProperty("error");
    const bigStored = new Uint8Array(MAX_STORED_WORLD_IMAGE_BYTES + 1);
    bigStored.set(png());
    const r = await saveWorldImage(bigStored);
    expect(r).toHaveProperty("error");
    expect((r as { error: string }).error).toContain("كبيرة");
    const edge = new Uint8Array(MAX_STORED_WORLD_IMAGE_BYTES);
    edge.set(png());
    expect(await saveWorldImage(edge)).toHaveProperty("id");
    h.rows.clear();
    expect(h.rows.size).toBe(0);
  });
  it("stops at the total cap with a plain sentence, but an already-stored picture still answers", async () => {
    for (let i = 0; i < MAX_WORLD_IMAGES; i++) h.rows.set(`fill${i}`, { id: `fill${i}`, ext: "png", mime: "image/png", bytes: Buffer.from(png()), size: 16 });
    const r = await saveWorldImage(png(20));
    expect(r).toHaveProperty("error");
    expect((r as { error: string }).error).toContain(String(MAX_WORLD_IMAGES));
    expect(h.rows.size).toBe(MAX_WORLD_IMAGES);
    // the same picture again, when it is already in, is not a new one
    h.rows.delete("fill0");
    const first = await saveWorldImage(png(20));
    expect(first).toHaveProperty("id");
    expect(await saveWorldImage(png(20))).toEqual(first);
  });
  it("a database that is down answers with a plain sentence (no disk talk)", async () => {
    h.broken = true;
    const r = await saveWorldImage(png());
    expect(r).toEqual({ error: "ما قدرت أحفظ الصورة — جرّب كمان مرة" });
  });
  it("reads nothing for a bad or missing name", async () => {
    expect(await readWorldImage("../../etc/passwd")).toBeNull();
    expect(await readWorldImage("0000000000000000.png")).toBeNull();
  });

  describe("pictures an older version kept as files", () => {
    const oldId = imageId(png(30));
    const oldWebp = webp();
    const webpId = imageId(oldWebp);
    beforeEach(async () => {
      await mkdir(path.join(dir, "world"), { recursive: true });
      await writeFile(path.join(dir, "world", `${oldId}.png`), png(30));
      await writeFile(path.join(dir, "world", `${webpId}.webp`), oldWebp);
      await writeFile(path.join(dir, "world", "notes.txt"), "x");
      await writeFile(path.join(dir, "world", "badbad.png"), "not a png"); // a name this site could give, with bytes that are not a picture
    });
    afterAll(async () => rm(path.join(dir, "world"), { recursive: true, force: true }));

    it("a first view of an old file serves it and copies it into the database; the file stays", async () => {
      expect(h.rows.size).toBe(0);
      const back = await readWorldImage(`${oldId}.png`);
      expect(Buffer.from(back!.bytes)).toEqual(Buffer.from(png(30)));
      expect(back?.type).toBe("image/png");
      expect(h.rows.has(oldId)).toBe(true);
      expect(await readdir(path.join(dir, "world"))).toContain(`${oldId}.png`);
      // now the old copy can go and it still answers
      await rm(path.join(dir, "world", `${oldId}.png`));
      expect(Buffer.from((await readWorldImage(`${oldId}.png`))!.bytes)).toEqual(Buffer.from(png(30)));
    });
    it("the database being down on the first view still serves the old file", async () => {
      h.broken = true;
      expect(Buffer.from((await readWorldImage(`${oldId}.png`))!.bytes)).toEqual(Buffer.from(png(30)));
    });
    it("a bad old file is not served or copied", async () => {
      expect(await readWorldImage("badbad.png")).toBeNull();
      expect(h.rows.has("badbad")).toBe(false);
    });
    it("migrateWorldFilesToDb copies every good file not yet there, keeps the files, and a second run adds nothing", async () => {
      const first = await migrateWorldFilesToDb();
      expect(first.copied).toBe(2);
      expect([...h.rows.keys()].sort()).toEqual([oldId, webpId].sort());
      expect((await readdir(path.join(dir, "world"))).length).toBe(4);
      expect((await migrateWorldFilesToDb()).copied).toBe(0);
    });
    it("no old folder at all is fine", async () => {
      await rm(path.join(dir, "world"), { recursive: true, force: true });
      expect(await migrateWorldFilesToDb()).toEqual({ copied: 0, skipped: 0 });
    });
  });
});
