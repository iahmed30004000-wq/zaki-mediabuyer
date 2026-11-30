/**
 * WORLD · S3 — the picture of the empty office: which one (the theme cookie), the three states of it (shown → fading → gone), that it is in the server's HTML with its size written, and that the two files are small real WebP pictures of the size the code says.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";
import { THEME_KEYS, isDarkTheme } from "@/lib/themes/registry";
import { POSTER_FADE_MS, POSTER_SIZE, POSTER_SRC, nextPosterPhase, posterVariantFor, posterVariantFromClasses, type PosterPhase } from "@/components/ui/world/poster";
import { MAP_BOX_CLASS, PosterVariantContext, WorldMapLoading, WorldPoster } from "@/components/ui/world/world-poster";

describe("which picture", () => {
  it("is the dark one only when the theme cookie says a dark theme", () => {
    expect(posterVariantFor("zaki-dark")).toBe("dark");
    expect(posterVariantFor("zaki")).toBe("light");
  });
  it("is light for no cookie, an empty one or one nobody knows", () => {
    expect(posterVariantFor(undefined)).toBe("light");
    expect(posterVariantFor(null)).toBe("light");
    expect(posterVariantFor("")).toBe("light");
    expect(posterVariantFor("neon")).toBe("light");
  });
  it("follows every theme of the registry: a dark theme gets the dark picture, never the light one by accident", () => {
    for (const key of THEME_KEYS) expect(posterVariantFor(key)).toBe(isDarkTheme(key) ? "dark" : "light");
  });
  it("reads the `dark` class of the page's root in the browser (the root layout writes it from the same cookie)", () => {
    expect(posterVariantFromClasses("a b dark")).toBe("dark");
    expect(posterVariantFromClasses("dark")).toBe("dark");
    expect(posterVariantFromClasses("a b")).toBe("light");
    expect(posterVariantFromClasses("darker")).toBe("light");
    expect(posterVariantFromClasses(undefined)).toBe("light");
  });
});

describe("the states of the picture", () => {
  const run = (events: ("frame" | "flat" | "faded")[], reduced = false, from: PosterPhase = "shown"): PosterPhase => events.reduce((p, e) => nextPosterPhase(p, e, reduced), from);
  it("stays while the world loads (nothing to tell it yet)", () => {
    expect(run([])).toBe("shown");
    // the fade ending before any frame means nothing
    expect(run(["faded"])).toBe("shown");
  });
  it("the first frame starts the fade; the end of the fade removes it", () => {
    expect(run(["frame"])).toBe("fading");
    expect(run(["frame", "faded"])).toBe("gone");
  });
  it("with reduced motion the swap is instant: no fade", () => {
    expect(run(["frame"], true)).toBe("gone");
  });
  it("no WebGL (the flat map) removes it at once", () => {
    expect(run(["flat"])).toBe("gone");
  });
  it("only goes forward: a late frame or a second fade changes nothing, and it never comes back", () => {
    expect(run(["frame", "frame"])).toBe("fading");
    expect(run(["frame", "faded", "frame"])).toBe("gone");
    expect(run(["frame", "faded", "faded"])).toBe("gone");
    expect(run(["frame"], false, "gone")).toBe("gone");
  });
  it("the fade is quick (the owner asked for 250 ms at most)", () => {
    expect(POSTER_FADE_MS).toBeGreaterThan(0);
    expect(POSTER_FADE_MS).toBeLessThanOrEqual(250);
  });
});

describe("the markup", () => {
  it("is an <img> with its size written, high priority, an Arabic alt, and on the right file", () => {
    const html = renderToStaticMarkup(createElement(WorldPoster, { variant: "light" }));
    expect(html).toContain(`src="${POSTER_SRC.light}"`);
    expect(html).toContain(`width="${POSTER_SIZE.width}"`);
    expect(html).toContain(`height="${POSTER_SIZE.height}"`);
    expect(html).toContain('fetchPriority="high"');
    expect(html).toMatch(/alt="[؀-ۿ ]+"/);
    expect(html).toContain("data-world-poster");
    expect(html).toContain("absolute inset-0");
    expect(html).toContain("object-cover");
  });
  it("fades with opacity alone (no size, no position change)", () => {
    const fading = renderToStaticMarkup(createElement(WorldPoster, { variant: "dark", phase: "fading" }));
    expect(fading).toContain("opacity-0");
    expect(fading).toContain("transition-opacity");
    expect(fading).toContain('aria-hidden="true"');
    expect(fading).toContain(`transition-duration:${POSTER_FADE_MS}ms`);
    expect(fading).toContain(POSTER_SRC.dark);
  });
  it("is gone when gone", () => {
    expect(renderToStaticMarkup(createElement(WorldPoster, { variant: "light", phase: "gone" }))).toBe("");
  });
  it("the stand-in the server writes holds the picture the page chose, inside the same box as the 3D map", () => {
    const dark = renderToStaticMarkup(createElement(PosterVariantContext.Provider, { value: "dark" }, createElement(WorldMapLoading)));
    expect(dark).toContain(POSTER_SRC.dark);
    expect(dark).not.toContain(POSTER_SRC.light);
    expect(dark).toContain(MAP_BOX_CLASS.replaceAll("&", "&amp;"));
    // React writes a `preload` link for it too, so the browser asks for the file before it reaches the <img>
    expect(dark).toContain('rel="preload"');
    expect(dark).toContain("عم نجهّز المكتب");
    // nobody said: light
    expect(renderToStaticMarkup(createElement(WorldMapLoading))).toContain(POSTER_SRC.light);
  });
});

describe("the files", () => {
  for (const variant of ["light", "dark"] as const) {
    it(`${variant}: a real WebP of ${POSTER_SIZE.width}×${POSTER_SIZE.height}, 40 KB or less`, async () => {
      const file = path.join(process.cwd(), "public", POSTER_SRC[variant]);
      expect(statSync(file).size).toBeLessThanOrEqual(40 * 1024);
      const buf = readFileSync(file);
      expect(buf.subarray(0, 4).toString()).toBe("RIFF");
      expect(buf.subarray(8, 12).toString()).toBe("WEBP");
      const meta = await sharp(buf).metadata();
      expect(meta.width).toBe(POSTER_SIZE.width);
      expect(meta.height).toBe(POSTER_SIZE.height);
    });
  }
});

describe("the early hint in the answer's header", () => {
  it("asks for the dark picture on a dark cookie and the light one otherwise, on the office page only, with the same files the code uses", async () => {
    // next.config.mjs has no types (allowJs is off), so it is loaded by address
    const url = new URL("../next.config.mjs", import.meta.url).href;
    const { POSTER_PRELOAD_RULES } = (await import(/* @vite-ignore */ url)) as { POSTER_PRELOAD_RULES: { source: string; has?: { key: string; value: string }[]; missing?: unknown[]; headers: { key: string; value: string }[] }[] };
    expect(POSTER_PRELOAD_RULES).toHaveLength(2);
    const dark = POSTER_PRELOAD_RULES.find((r) => r.has)!;
    const light = POSTER_PRELOAD_RULES.find((r) => r.missing)!;
    for (const r of POSTER_PRELOAD_RULES) expect(r.source).toBe("/office");
    expect(dark.has![0]).toMatchObject({ key: "mb_theme", value: "zaki-dark" });
    expect(dark.headers[0]!.value).toContain(`<${POSTER_SRC.dark}>`);
    expect(light.headers[0]!.value).toContain(`<${POSTER_SRC.light}>`);
    for (const r of POSTER_PRELOAD_RULES) expect(r.headers[0]!.value).toMatch(/rel=preload; as=image; fetchpriority=high/);
    // the cookie value is a theme of the registry that is dark
    expect(isDarkTheme("zaki-dark")).toBe(true);
  });
});
