import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTOR_PRESETS } from "@/core/pieces";
import { WORLD_IMAGE_RE, isWorldImage } from "@/core/world";
import { ASSETS, CHAR_PRESETS, DEFAULT_AVATAR_PRESETS } from "@/components/ui/world/assets";

const pub = (u: string) => join(process.cwd(), "public", u);

describe("world assets", () => {
  it("has 8 models and 17 pictures", () => {
    expect(Object.keys(ASSETS.models)).toHaveLength(8);
    expect(Object.keys(ASSETS.chars)).toHaveLength(17);
    expect(CHAR_PRESETS).toHaveLength(17);
  });

  it("every listed file exists on disk", () => {
    for (const u of [...Object.values(ASSETS.models), ...Object.values(ASSETS.chars)]) expect(existsSync(pub(u)), u).toBe(true);
  });

  it("models are .glb under /world/models", () => {
    for (const [n, u] of Object.entries(ASSETS.models)) expect(u).toBe(`/world/models/${n}.glb`);
  });

  it("every picture address matches the world image pattern", () => {
    for (const u of Object.values(ASSETS.chars)) {
      expect(WORLD_IMAGE_RE.test(u), u).toBe(true);
      expect(isWorldImage(u)).toBe(true);
    }
  });

  it("the picker grid is in order and points at listed pictures", () => {
    expect(CHAR_PRESETS.map((p) => p.key)).toEqual(["muse", "claude", "grok", "red", "girl", ...Array.from({ length: 12 }, (_, i) => `dot${i}`)]);
    for (const p of CHAR_PRESETS) expect(ASSETS.chars[p.key]).toBe(p.url);
  });

  it("defaults point at listed pictures and at real presets", () => {
    for (const [preset, key] of Object.entries(DEFAULT_AVATAR_PRESETS)) {
      expect(ASSETS.chars[key], key).toBeTruthy();
      expect(ACTOR_PRESETS.some((p) => p.key === preset), preset).toBe(true);
    }
    expect(DEFAULT_AVATAR_PRESETS).toEqual({ muse: "muse", claude: "claude", grok: "grok" });
  });
});
