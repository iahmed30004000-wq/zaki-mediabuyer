import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PIECE_VARS, exemptPairs, hexToRgb, pieceTokens } from "../scripts/parity-exempt";
import { diffRgba, type Rgba } from "../scripts/parity-lib";

const lego = readFileSync("src/lego/lego.css", "utf8");
const contrast = readFileSync("src/lego/contrast.css", "utf8");

const solid = (w: number, h: number, hex: string): Rgba => {
  const [r, g, b] = hexToRgb(hex);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([r, g, b, 255], i * 4);
  return { width: w, height: h, data };
};

describe("parity exemption — the piece colours S5 darkened, as data", () => {
  it("is derived from the two stylesheets: one pair per piece variable, per theme, mockup value -> S5 value", () => {
    for (const theme of ["light", "dark"] as const) {
      const base = pieceTokens(lego, theme);
      const over = pieceTokens(contrast, theme);
      const pairs = exemptPairs(lego, contrast, theme);
      expect(pairs.map((p) => p.mockup)).toEqual(PIECE_VARS.map((v) => base[v]));
      expect(pairs.map((p) => p.site)).toEqual(PIECE_VARS.map((v) => over[v]));
      expect(pairs.length).toBe(6);
    }
  });

  it("holds the values the mockup and S5 actually have", () => {
    const light = exemptPairs(lego, contrast, "light");
    expect(light.find((p) => p.why.startsWith("--proc"))).toMatchObject({ mockup: "#0A8E8E", site: "#097C7C" });
    const dark = exemptPairs(lego, contrast, "dark");
    expect(dark.find((p) => p.why.startsWith("--ppl"))).toMatchObject({ mockup: "#E63C87", site: "#D41B6D" });
  });

  it("only piece variables are ever paired; a variable the contrast sheet does not override, or leaves unchanged, is not", () => {
    const l = ".lego{--get:#2F6BFF;--proc:#0A8E8E;--flow:#FFC533;--ink:#171A2B}";
    const c = ".lego{--get:#2060FF;--proc:#0A8E8E;--flow:#E0A800;--ink:#000000}";
    expect(exemptPairs(l, c, "light")).toEqual([expect.objectContaining({ mockup: "#2F6BFF", site: "#2060FF" })]);
    expect(exemptPairs(l, c, "dark")).toEqual([]);
  });

  it("keeps the themes apart", () => {
    const l = ".lego{--get:#111111}html.dark .lego{--get:#222222}";
    const c = ".lego{--get:#101010}html.dark .lego,html[data-theme=\"dark\"] .lego{--get:#202020}";
    expect(exemptPairs(l, c, "light")).toEqual([expect.objectContaining({ mockup: "#111111", site: "#101010" })]);
    expect(exemptPairs(l, c, "dark")).toEqual([expect.objectContaining({ mockup: "#222222", site: "#202020" })]);
  });
});

describe("parity diff — the exemption in the pixel count", () => {
  const pairs = exemptPairs(lego, contrast, "light");

  it("a darkened fill is equal when the pair is listed, and counted as exempted", () => {
    const m = solid(10, 10, "#0A8E8E");
    const s = solid(10, 10, "#097C7C");
    expect(diffRgba(m, s).differing).toBe(100);
    const r = diffRgba(m, s, { exempt: pairs });
    expect(r.differing).toBe(0);
    expect(r.strictRatio).toBe(0);
    expect(r.exempted.find((e) => e.mockup === "#0A8E8E")?.pixels).toBe(100);
    expect(r.exempted.filter((e) => e.pixels > 0)).toHaveLength(1);
  });

  it("any other colour difference still counts, also on a listed colour", () => {
    // the right mockup colour, a wrong site colour
    expect(diffRgba(solid(5, 5, "#0A8E8E"), solid(5, 5, "#D41B6D"), { exempt: pairs }).differing).toBe(25);
    // the right site colour, a wrong mockup colour
    expect(diffRgba(solid(5, 5, "#FF0000"), solid(5, 5, "#097C7C"), { exempt: pairs }).differing).toBe(25);
    // an unrelated colour pair
    expect(diffRgba(solid(5, 5, "#FFFFFF"), solid(5, 5, "#000000"), { exempt: pairs }).differing).toBe(25);
  });

  it("the pair is directional: the site's colour on the mockup side is not forgiven", () => {
    expect(diffRgba(solid(5, 5, "#097C7C"), solid(5, 5, "#0A8E8E"), { exempt: pairs }).differing).toBe(25);
  });

  it("a pair of the other theme is not on the list", () => {
    const dark = exemptPairs(lego, contrast, "dark");
    // light --get against the dark list
    expect(diffRgba(solid(5, 5, "#2F6BFF"), solid(5, 5, "#2060FF"), { exempt: dark }).differing).toBe(25);
    expect(diffRgba(solid(5, 5, "#2F6BFF"), solid(5, 5, "#2060FF"), { exempt: exemptPairs(lego, contrast, "light") }).differing).toBe(0);
  });

  it("does not widen the tolerance: the pair still allows only the per-channel tolerance around each colour", () => {
    expect(diffRgba(solid(4, 4, "#0A8E8E"), solid(4, 4, "#097C7C"), { exempt: [{ mockup: "#0A8E8E", site: "#097C7C", why: "t" }] }).differing).toBe(0);
    // site 12 off the listed colour on two channels (and far from the mockup's)
    expect(diffRgba(solid(4, 4, "#0A8E8E"), solid(4, 4, "#097070"), { exempt: [{ mockup: "#0A8E8E", site: "#097C7C", why: "t" }] }).differing).toBe(16);
    expect(diffRgba(solid(4, 4, "#0A8E8E"), solid(4, 4, "#097C7C"), { exempt: [] }).differing).toBe(16);
  });
});

describe("parity diff — the same colours when only partly there (white and black shares over the fill)", () => {
  const pairs = exemptPairs(lego, contrast, "dark");
  const ppl = pairs.find((p) => p.why.startsWith("--ppl"))!;
  /** a solid image of `hex` with `a` of `over` on top, as a hex */
  const tint = (hex: string, a: number, over: 0 | 255): string =>
    "#" + hexToRgb(hex).map((c) => Math.round(c + a * (over - c)).toString(16).padStart(2, "0")).join("");

  it("a share of white over the fill (the icon tile, an anti-aliased edge) is equal when both sides have the same share", () => {
    for (const a of [0.2, 0.5]) {
      const r = diffRgba(solid(6, 6, tint(ppl.mockup, a, 255)), solid(6, 6, tint(ppl.site, a, 255)), { exempt: pairs });
      expect(r.differing).toBe(0);
      expect(r.exempted.find((e) => e.mockup === ppl.mockup)).toMatchObject({ white: 36, black: 0, flat: 0 });
    }
  });

  it("the shade under a chip (a share of black over the fill) is equal when both sides have the same share", () => {
    const r = diffRgba(solid(6, 6, tint(ppl.mockup, 0.25, 0)), solid(6, 6, tint(ppl.site, 0.25, 0)), { exempt: pairs });
    expect(r.differing).toBe(0);
    expect(r.exempted.find((e) => e.mockup === ppl.mockup)).toMatchObject({ white: 0, black: 36 });
  });

  it("different shares on the two sides still count (it is the same share, not any lighter pixel)", () => {
    expect(diffRgba(solid(6, 6, tint(ppl.mockup, 0.2, 255)), solid(6, 6, tint(ppl.site, 0.6, 255)), { exempt: pairs }).differing).toBe(36);
    // white on one side, black on the other
    expect(diffRgba(solid(6, 6, tint(ppl.mockup, 0.3, 255)), solid(6, 6, tint(ppl.site, 0.3, 0)), { exempt: pairs }).differing).toBe(36);
  });

  it("a blend of another colour, or of a colour that is not on the list, still counts", () => {
    // the mockup side is white over a colour that is not a listed one
    expect(diffRgba(solid(6, 6, tint("#336699", 0.3, 255)), solid(6, 6, tint("#2A5A8A", 0.3, 255)), { exempt: pairs }).differing).toBe(36);
    // the site side is white over a different colour than S5's
    expect(diffRgba(solid(6, 6, tint(ppl.mockup, 0.3, 255)), solid(6, 6, tint("#2A5A8A", 0.3, 255)), { exempt: pairs }).differing).toBe(36);
  });

  it("can be turned off: only the flat fill is then exempt", () => {
    const m = solid(6, 6, tint(ppl.mockup, 0.2, 255));
    const s = solid(6, 6, tint(ppl.site, 0.2, 255));
    expect(diffRgba(m, s, { exempt: pairs, blend: false }).differing).toBe(36);
    expect(diffRgba(solid(6, 6, ppl.mockup), solid(6, 6, ppl.site), { exempt: pairs, blend: false }).differing).toBe(0);
  });

  it("a half-transparent pixel is never exempt", () => {
    const m = solid(3, 3, ppl.mockup);
    const s = solid(3, 3, ppl.site);
    (s.data as Uint8Array).fill(128, 3, 4);
    expect(diffRgba(m, s, { exempt: pairs }).differing).toBe(1);
  });
});

