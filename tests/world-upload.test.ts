import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_WORLD_IMAGE_BYTES, checkWorldImage, imageId, parseFileName, readWorldImage, saveWorldImage, sniffImage } from "@/server/world-upload";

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

describe("save and read back", () => {
  let dir = "";
  const before = process.env.STORAGE_DIR;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "world-upload-"));
    process.env.STORAGE_DIR = dir;
  });
  afterAll(async () => {
    if (before === undefined) delete process.env.STORAGE_DIR;
    else process.env.STORAGE_DIR = before;
    await rm(dir, { recursive: true, force: true });
  });

  it("stores by hash, reads back the same bytes, and the same picture is one file", async () => {
    const a = await saveWorldImage(png());
    const b = await saveWorldImage(png());
    expect(a).toEqual(b);
    if ("error" in a) throw new Error(a.error);
    expect(a.ext).toBe("png");
    const back = await readWorldImage(`${a.id}.png`);
    expect(back?.type).toBe("image/png");
    expect(Buffer.from(back!.bytes)).toEqual(Buffer.from(png()));
    expect(await readdir(path.join(dir, "world"))).toEqual([`${a.id}.png`]);
  });
  it("refuses a wrong file and stores nothing", async () => {
    expect(await saveWorldImage(jpeg())).toHaveProperty("error");
  });
  it("reads nothing for a bad or missing name", async () => {
    expect(await readWorldImage("../../etc/passwd")).toBeNull();
    expect(await readWorldImage("0000000000000000.png")).toBeNull();
  });
});
