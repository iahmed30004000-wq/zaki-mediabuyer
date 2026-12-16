/**
 * D223 · the name and the logo of the site: «Zaki Task» comes from ONE place (src/lib/brand.ts) and reaches the manifest, the tab title, the sidebar and the door; the app icons are cut from the one 512×512 logo (any + maskable + apple + favicon).
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

// the layout loads its fonts with next/font, which only runs inside Next
vi.mock("next/font/google", () => ({ Changa: () => ({ variable: "" }), Cairo: () => ({ variable: "" }), IBM_Plex_Sans_Arabic: () => ({ variable: "" }), IBM_Plex_Sans: () => ({ variable: "" }) }));
import manifest from "@/app/manifest";
import { metadata } from "@/app/layout";
import { APP_LOGO, APP_NAME, APP_TAGLINE } from "@/lib/brand";
import { AR } from "@/lib/i18n/dict";

const pub = (p: string) => path.resolve(__dirname, "..", "public", p.replace(/^\//, ""));

describe("the name", () => {
  it("is Zaki Task in the manifest (name and short_name), the tab title and the door", () => {
    expect(APP_NAME).toBe("Zaki Tasks");
    const m = manifest();
    expect([m.name, m.short_name]).toEqual(["Zaki Tasks", "Zaki Tasks"]);
    expect(metadata.title).toEqual({ default: "Zaki Tasks", template: "%s · Zaki Tasks" });
    expect(metadata.applicationName).toBe("Zaki Tasks");
    expect(AR["app.name"]).toBe("Zaki Tasks");
  });
  it("the line under the name is one constant («مدير المهمات»): the sidebar and the manifest's description use it", () => {
    expect(APP_TAGLINE).toBe("مدير المهمات");
    expect(manifest().description).toContain(APP_TAGLINE);
  });
  it("leaves the start address and the scope alone", () => {
    const m = manifest();
    expect([m.start_url, m.scope]).toEqual(["/office", "/"]);
  });
});

describe("the icons", () => {
  it("the source logo is a 512×512 WebP square", async () => {
    const meta = await sharp(pub(APP_LOGO)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 512, 512]);
  });
  it("no thin light line around the rounded square at the corners: the diagonal from each corner is smooth (the outside of the rounded square is filled with the edge's own colour)", async () => {
    const { data, info } = await sharp(pub(APP_LOGO)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const lum = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return data[i]! + data[i + 1]! + data[i + 2]!;
    };
    for (const [sx, sy, ox, oy] of [[1, 1, 0, 0], [-1, 1, 511, 0], [1, -1, 0, 511], [-1, -1, 511, 511]] as const) {
      let worst = 0;
      for (let i = 1; i < 70; i++) worst = Math.max(worst, Math.abs(lum(ox + sx * i, oy + sy * i) - lum(ox + sx * (i - 1), oy + sy * (i - 1))));
      expect(worst, `corner ${ox},${oy}`).toBeLessThan(14);
    }
  });
  it("every icon the manifest and the head name exists, at the size it says", async () => {
    const m = manifest();
    for (const i of m.icons ?? []) {
      const meta = await sharp(pub(i.src)).metadata();
      expect(`${meta.width}x${meta.height}`, i.src).toBe(i.sizes);
    }
    expect((m.icons ?? []).map((i) => i.purpose)).toEqual(["any", "any", "maskable"]);
    for (const [f, s] of [["icons/apple-touch.png", 180], ["icons/favicon-32.png", 32], ["icons/favicon-16.png", 16], ["icons/favicon-48.png", 48]] as const) expect((await sharp(pub(f)).metadata()).width, f).toBe(s);
  });
  it("favicon.ico holds three PNGs (16 · 32 · 48)", () => {
    const b = fs.readFileSync(pub("favicon.ico"));
    expect([b.readUInt16LE(0), b.readUInt16LE(2), b.readUInt16LE(4)]).toEqual([0, 1, 3]);
    expect([0, 1, 2].map((i) => b.readUInt8(6 + 16 * i))).toEqual([16, 32, 48]);
  });
  it("the maskable icon keeps the drawing inside the safe circle: the corners are the logo's colours and the middle is the drawing", async () => {
    const { data, info } = await sharp(pub("icons/maskable-512.png")).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [0, 1, 2].map((c) => data[(y * info.width + x) * info.channels + c]!);
    const dark = (p: number[]) => p[0]! < 110 && p[2]! < 190;
    expect([at(2, 2), at(509, 509)].every(dark)).toBe(true);
    // the very border of the picture is background, never white
    for (const x of [0, 128, 256, 384, 511]) expect(at(x, 0).every((v) => v < 200)).toBe(true);
  });
});
