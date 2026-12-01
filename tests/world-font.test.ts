import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * S4 — the fewest font files. The root layout does not ask the browser for the site's two faces (Changa, IBM Plex Sans Arabic) on every route any more (`preload: false`): a route fetches a file when it draws text in it. The 3D map letters its signs and
 * name tags in Changa without any DOM text in that face, so it asks for the face itself (`world/font.ts`) and waits a little for it before it measures text.
 */
const R = path.resolve(__dirname, "..");

describe("the root layout", () => {
  const src = readFileSync(path.join(R, "src/app/layout.tsx"), "utf8");
  it("does not preload the site's two faces (the lego screens draw in Baloo; the browser fetches the others when text uses them)", () => {
    const changa = src.slice(src.indexOf("Changa({"), src.indexOf("});", src.indexOf("Changa({")));
    const plex = src.slice(src.indexOf("IBM_Plex_Sans_Arabic({"), src.indexOf("});", src.indexOf("IBM_Plex_Sans_Arabic({")));
    expect(changa).toContain("preload: false");
    expect(plex).toContain("preload: false");
    // the look is the same: the same weights, the same subsets, `swap` with the metric-matched fallback Next writes
    expect(changa).toContain('weight: ["500", "700", "800"]');
    expect(plex).toContain('weight: ["400", "500", "600", "700"]');
    expect(changa).toContain('display: "swap"');
    expect(plex).toContain('display: "swap"');
  });
  it("the lego face (Baloo) stays preloaded: the header and the bottom bar of every route are drawn in it", () => {
    const baloo = readFileSync(path.join(R, "src/lego/font.ts"), "utf8");
    expect(baloo).not.toContain("preload: false");
  });
});

describe("world/font.ts", () => {
  let loads: { font: string; text: string }[];
  beforeEach(() => {
    vi.resetModules();
    loads = [];
    vi.stubGlobal("document", {
      documentElement: {},
      fonts: { load: (font: string, text: string) => (loads.push({ font, text }), Promise.resolve([])) },
    });
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => "'Changa', 'Changa Fallback'" }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("asks once for the three weights of the site's display face only, with Arabic and Latin letters (two files)", async () => {
    const { loadWorldFont } = await import("../src/components/ui/world/font");
    await loadWorldFont();
    await loadWorldFont();
    expect(loads.map((l) => l.font)).toEqual(["500 40px 'Changa', 'Changa Fallback'", "700 40px 'Changa', 'Changa Fallback'", "800 40px 'Changa', 'Changa Fallback'"]);
    expect(loads.every((l) => /[؀-ۿ]/.test(l.text) && /[A-Za-z]/.test(l.text))).toBe(true);
    // never the fallback list of fontFace(): that would ask for IBM Plex too
    expect(loads.every((l) => !l.font.includes("IBM Plex"))).toBe(true);
  });

  it("the first build waits for the face, but never longer than FONT_WAIT_MS", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { documentElement: {}, fonts: { load: () => new Promise(() => undefined) } });
    const { worldFontReady, FONT_WAIT_MS } = await import("../src/components/ui/world/font");
    let done = false;
    void worldFontReady().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(FONT_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toBe(true);
  });

  it("a browser without `document.fonts` (the server, an old one) answers at once", async () => {
    vi.stubGlobal("document", { documentElement: {} });
    const { loadWorldFont, fontFace } = await import("../src/components/ui/world/font");
    await expect(loadWorldFont()).resolves.toBeUndefined();
    expect(fontFace()).toContain("Changa");
  });

  it("the page's own script asks for the face (warmWorld) and the map waits for it before it builds", () => {
    expect(readFileSync(path.join(R, "src/components/ui/world/warm.ts"), "utf8")).toContain("loadWorldFont()");
    expect(readFileSync(path.join(R, "src/components/ui/world/world-3d.tsx"), "utf8")).toContain("await worldFontReady()");
    // draw.ts keeps saying `fontFace` for the files that already take it from there
    expect(readFileSync(path.join(R, "src/components/ui/world/draw.ts"), "utf8")).toContain("export { fontFace }");
  });
});
