import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CLIP_NAMES } from "@/components/ui/world/characters/gltf/look";

const DIR = path.join(process.cwd(), "public/world/models");
const json = (f: string): { animations?: { name: string }[]; materials?: { name: string }[]; extensionsRequired?: string[] } => {
  const b = readFileSync(path.join(DIR, f));
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
};
const files = readdirSync(DIR).filter((f) => f.endsWith(".glb"));

describe("the models of the office (public/world/models)", () => {
  it("are small: every one meshopt-compressed, all together under 2.5 MB", () => {
    expect(files.length).toBe(8);
    const total = files.reduce((n, f) => n + statSync(path.join(DIR, f)).size, 0);
    expect(total).toBeLessThanOrEqual(2.5 * 1024 * 1024);
    for (const f of files) expect(json(f).extensionsRequired).toContain("EXT_meshopt_compression");
  });

  it("keep the clips the world plays (walk · idle · work · yes · fail) and the materials it recolours", () => {
    for (const f of files) {
      const bot = f === "RobotExpressive.glb";
      const names = (json(f).animations ?? []).map((a) => a.name);
      for (const key of ["idle", "walk", "work", "yes", "fail"] as const) {
        const want = CLIP_NAMES[key][bot ? "bot" : "person"];
        expect(want.some((n) => names.includes(n)), `${f} has a clip for ${key} (${want.join("/")})`).toBe(true);
      }
      const mats = (json(f).materials ?? []).map((m) => m.name.toLowerCase());
      for (const m of bot ? ["main", "grey"] : ["shirt", "hair", "skin", "face"]) expect(mats, `${f} keeps material ${m}`).toContain(m);
      if (!bot) expect(mats.includes("pants") || mats.includes("black"), `${f} keeps its trousers material`).toBe(true);
    }
  });
});

describe("the headers of /world/*", () => {
  it("are cached for a year and immutable, and every other header stays", async () => {
    // next.config.mjs has no types (allowJs is off), so it is loaded by address
    const mod = await import(/* @vite-ignore */ new URL("../next.config.mjs", import.meta.url).href);
    const rules: { source: string; headers: { key: string; value: string }[] }[] = await mod.default.headers();
    const world = rules.find((r) => r.source === "/world/:path*");
    expect(world?.headers).toContainEqual({ key: "Cache-Control", value: "public, max-age=31536000, immutable" });
    const all = rules.find((r) => r.source === "/:path*");
    expect(all?.headers.map((h) => h.key)).toEqual(expect.arrayContaining(["X-Frame-Options", "X-Content-Type-Options", "Strict-Transport-Security"]));
  });
});
