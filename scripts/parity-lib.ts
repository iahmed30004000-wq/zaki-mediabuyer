/**
 * LEGO PARITY P6 — the pure part of the visual diff (scripts/parity-diff.ts): count the pixels that differ between two RGBA images, with masks. No I/O, no browser, no sharp:
 * it works on raw RGBA buffers so a vitest can feed it synthetic images (tests/parity-diff.test.ts).
 */
import { hexToRgb, type ExemptPair, type Rgb } from "./parity-exempt";

/** A raw RGBA image: `data.length === width * height * 4`. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray | Buffer;
}

/** A rectangle in image pixels (`x`, `y` = top-left, `w`, `h` = size). A mask is a rectangle that is left out of the count. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DiffOptions {
  /**
   * Accepted colour changes (scripts/parity-exempt.ts): a pixel is equal when (mockup pixel, site pixel) is one of these pairs, each channel within `tolerance`. Not a tolerance: every other difference counts.
   */
  exempt?: readonly ExemptPair[];
  /**
   * Also accept the same accepted change where the piece colour is only partly there: a pixel that is `α` white (or black) over the mockup's colour on one side and the SAME `α` of it over S5's colour on the other
   * (the icon tile — white at 20 % over the fill —, the anti-aliased edge of white text and white chips on that fill, the soft shade under a chip). Only listed pairs, only white or black, one common `α`, same tolerance. Default true.
   */
  blend?: boolean;
  /** how much each channel may differ before the pixel counts (forgives anti-aliasing): 0…255 */
  tolerance?: number;
  /** left out of the count (and painted grey in the diff image) */
  masks?: readonly Rect[];
  /**
   * Forgives a text edge that sits a fraction of a pixel elsewhere (two renderings of the same face are never sub-pixel identical): a pixel that differs is still equal when, within `radius` pixels of it in the
   * other image, there is one that matches it — and the same the other way round, so a line that is only in one image is NOT forgiven. 0 = strict (the default).
   */
  radius?: number;
}

/** How many pixels an accepted pair made equal (pixels that differ beyond the tolerance and are equal only because of the pair). */
export interface ExemptUse extends ExemptPair {
  /** `flat + white + black` */
  pixels: number;
  /** the pixel is the fill itself (mockup colour on one side, S5's on the other) */
  flat: number;
  /** the pixel is the same share of white over the fill on both sides (the icon tile, the anti-aliased edge of white text and chips) */
  white: number;
  /** the pixel is the same share of black over the fill on both sides (the soft shade under a chip) */
  black: number;
}

export interface DiffResult {
  /** per accepted pair: the pixels it exempted (empty without `exempt`) */
  exempted: ExemptUse[];
  /** the canvas: the larger width and the larger height of the two */
  width: number;
  height: number;
  /** pixels of the canvas */
  total: number;
  /** pixels left out by the masks */
  masked: number;
  /** pixels that were counted (`total - masked`) */
  counted: number;
  /** pixels that differ beyond the tolerance (a pixel outside one of the two images counts as different) */
  differing: number;
  /** `differing / counted` (0 when nothing is counted) */
  ratio: number;
  /** the same without the sub-pixel forgiveness (`radius` 0; the accepted pairs still apply), for the record */
  strictRatio: number;
  /** an RGBA image of the canvas: equal = faint copy of the mockup, different = red, masked = grey */
  diff: Buffer;
}

/** The default tolerance per channel (out of 255). */
export const TOLERANCE = 10;

/** Marks `masks` on a `width × height` canvas: 1 = masked. Rectangles are clipped to the canvas. */
export function maskGrid(width: number, height: number, masks: readonly Rect[]): Uint8Array {
  const grid = new Uint8Array(width * height);
  for (const m of masks) {
    const x0 = Math.max(0, Math.floor(m.x));
    const y0 = Math.max(0, Math.floor(m.y));
    const x1 = Math.min(width, Math.ceil(m.x + m.w));
    const y1 = Math.min(height, Math.ceil(m.y + m.h));
    for (let y = y0; y < y1; y++) grid.fill(1, y * width + x0, y * width + Math.max(x0, x1));
  }
  return grid;
}

type Px = [number, number, number, number];

/** The pixel at (x, y), or null when it lies outside the image. */
function px(img: Rgba, x: number, y: number): [number, number, number, number] | null {
  if (x >= img.width || y >= img.height) return null;
  const i = (y * img.width + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!, img.data[i + 3]!];
}

/**
 * Compares two images on the larger canvas. A pixel differs when any channel (R, G, B, A) differs by more than `tolerance`; a pixel that exists in one image only differs too (so a page that is
 * longer or shorter than the mockup is punished, not hidden). Masked pixels are not counted.
 */
export function diffRgba(a: Rgba, b: Rgba, opts: DiffOptions = {}): DiffResult {
  const tol = opts.tolerance ?? TOLERANCE;
  const radius = Math.max(0, Math.floor(opts.radius ?? 0));
  const width = Math.max(a.width, b.width);
  const height = Math.max(a.height, b.height);
  const grid = maskGrid(width, height, opts.masks ?? []);
  const diff = Buffer.alloc(width * height * 4);
  const blendOn = opts.blend ?? true;
  const pairs = (opts.exempt ?? []).map((e) => ({ e, m: hexToRgb(e.mockup), s: hexToRgb(e.site), flat: 0, white: 0, black: 0 }));
  const within = (p: readonly number[], c: Rgb) => Math.abs(p[0]! - c[0]) <= tol && Math.abs(p[1]! - c[1]) <= tol && Math.abs(p[2]! - c[2]) <= tol;
  /** `colour` with a share `a` of `over` (white 255 or black 0) on top of it */
  const mixed = (c: Rgb, a: number, over: 0 | 255): Rgb => [0, 1, 2].map((k) => c[k]! + a * (over - c[k]!)) as Rgb;
  /** the share of `over` over the mockup colour `m` that makes `p`, read from the channel of `m` that is furthest from `over` (null when none is far enough to tell, or `p` is not on that line) */
  const shareOf = (p: readonly number[], m: Rgb, over: 0 | 255): number | null => {
    const k = [0, 1, 2].reduce((best, c) => (Math.abs(over - m[c]!) > Math.abs(over - m[best]!) ? c : best), 0);
    const span = over - m[k]!;
    if (Math.abs(span) < 8 * tol) return null;
    const a = (p[k]! - m[k]!) / span;
    return a >= -0.02 && a <= 1.02 ? Math.min(1, Math.max(0, a)) : null;
  };
  type Hit = { pair: (typeof pairs)[number]; kind: "flat" | "white" | "black" };
  /** the accepted pair a (mockup pixel, site pixel) belongs to, and whether it is the flat fill or the same share of white / black over it on both sides; opaque pixels only */
  const pairOf = (m: Px | null, s: Px | null): Hit | undefined => {
    if (!m || !s || m[3] < 255 - tol || s[3] < 255 - tol) return undefined;
    for (const x of pairs) if (within(m, x.m) && within(s, x.s)) return { pair: x, kind: "flat" };
    if (blendOn)
      for (const x of pairs)
        for (const [kind, over] of [["white", 255], ["black", 0]] as const) {
          const a = shareOf(m, x.m, over);
          if (a !== null && within(m, mixed(x.m, a, over)) && within(s, mixed(x.s, a, over))) return { pair: x, kind };
        }
    return undefined;
  };
  const plain = (p: Px | null, q: Px | null) => !!p && !!q && Math.abs(p[0] - q[0]) <= tol && Math.abs(p[1] - q[1]) <= tol && Math.abs(p[2] - q[2]) <= tol && Math.abs(p[3] - q[3]) <= tol;
  /** `p` is a pixel of the mockup and `q` of the site (or the other way round when `flip`): equal, or an accepted pair */
  const same = (p: Px | null, q: Px | null, flip = false) => plain(p, q) || !!(flip ? pairOf(q, p) : pairOf(p, q));
  /** is there a pixel of `to` within `radius` of (x, y) that matches `p`? */
  const near = (p: Px | null, to: Rgba, x: number, y: number, flip: boolean): boolean => {
    if (!p) return false;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) if (same(p, px(to, x + dx, y + dy), flip)) return true;
    return false;
  };
  let masked = 0;
  let differing = 0;
  let strict = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const pa = px(a, x, y);
      if (grid[y * width + x]) {
        masked++;
        diff[o] = diff[o + 1] = diff[o + 2] = 160;
        diff[o + 3] = 255;
        continue;
      }
      const pb = px(b, x, y);
      let bad = !same(pa, pb);
      if (bad) strict++;
      else if (!plain(pa, pb)) {
        const hit = pairOf(pa, pb)!;
        hit.pair[hit.kind]++;
      }
      if (bad && radius > 0 && pa && pb) bad = !(near(pa, b, x, y, false) && near(pb, a, x, y, true));
      if (bad) {
        differing++;
        diff[o] = 235;
        diff[o + 1] = 40;
        diff[o + 2] = 60;
      } else if (pa) {
        // equal: a faint copy of the mockup so the eye can place the red
        diff[o] = 255 - Math.round((255 - pa[0]) * 0.25);
        diff[o + 1] = 255 - Math.round((255 - pa[1]) * 0.25);
        diff[o + 2] = 255 - Math.round((255 - pa[2]) * 0.25);
      }
      diff[o + 3] = 255;
    }
  }
  const total = width * height;
  const counted = total - masked;
  return { width, height, total, masked, counted, differing, ratio: counted > 0 ? differing / counted : 0, strictRatio: counted > 0 ? strict / counted : 0, diff, exempted: pairs.map((x) => ({ ...x.e, pixels: x.flat + x.white + x.black, flat: x.flat, white: x.white, black: x.black })) };
}

/** The most pixels (as a share of the counted ones) a screen may differ by: 2 %. */
export const THRESHOLD = 0.02;

/** One screen's line of `report.json`. */
export interface ScreenReport {
  screen: string;
  theme: "light" | "dark";
  ratio: number;
  percent: string;
  /** the same count with no sub-pixel forgiveness */
  strictPercent: string;
  differing: number;
  counted: number;
  masked: number;
  /** the accepted colour pairs (scripts/parity-exempt.ts) and how many pixels each one made equal */
  exempted: ExemptUse[];
  mockup: { width: number; height: number };
  site: { width: number; height: number };
  /** why a part is masked, in words (the same text as docs/lego/shots/PARITY/NOTES.md) */
  masks: string[];
  pass: boolean;
}

/** `0.01234` → «1.23%». */
export const percentOf = (ratio: number): string => `${(ratio * 100).toFixed(2)}%`;
