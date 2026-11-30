import { describe, expect, it } from "vitest";
import { THRESHOLD, TOLERANCE, diffRgba, maskGrid, percentOf, type Rgba } from "../scripts/parity-lib";

/** A solid `w × h` image of one colour. */
function solid(w: number, h: number, rgba: [number, number, number, number] = [255, 255, 255, 255]): Rgba {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
}
/** Paints a rectangle of `img` (in place). */
function paint(img: Rgba, x: number, y: number, w: number, h: number, rgba: [number, number, number, number]): Rgba {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) (img.data as Uint8Array).set(rgba, (j * img.width + i) * 4);
  return img;
}

describe("parity diff — counting differing pixels", () => {
  it("identical images differ by nothing", () => {
    const r = diffRgba(solid(10, 10), solid(10, 10));
    expect(r).toMatchObject({ total: 100, masked: 0, counted: 100, differing: 0, ratio: 0 });
  });

  it("counts every pixel that differs beyond the tolerance, as a share of the counted ones", () => {
    const a = solid(10, 10);
    const b = paint(solid(10, 10), 0, 0, 2, 5, [0, 0, 0, 255]); // 10 pixels
    const r = diffRgba(a, b);
    expect(r.differing).toBe(10);
    expect(r.ratio).toBeCloseTo(0.1);
    expect(percentOf(r.ratio)).toBe("10.00%");
  });

  it("forgives anti-aliasing: a channel off by the tolerance or less is equal, one more is not", () => {
    const a = solid(4, 4, [100, 100, 100, 255]);
    expect(diffRgba(a, solid(4, 4, [100 + TOLERANCE, 100 - TOLERANCE, 100, 255])).differing).toBe(0);
    expect(diffRgba(a, solid(4, 4, [100 + TOLERANCE + 1, 100, 100, 255])).differing).toBe(16);
    // a custom tolerance
    expect(diffRgba(a, solid(4, 4, [130, 100, 100, 255]), { tolerance: 40 }).differing).toBe(0);
  });

  it("any one channel is enough, alpha included", () => {
    const a = solid(2, 2, [50, 50, 50, 255]);
    expect(diffRgba(a, solid(2, 2, [50, 50, 80, 255])).differing).toBe(4);
    expect(diffRgba(a, solid(2, 2, [50, 50, 50, 200])).differing).toBe(4);
  });

  it("a page that is longer or wider than the other is punished: the pixels that exist in one only differ", () => {
    const r = diffRgba(solid(10, 10), solid(10, 12));
    expect(r.width).toBe(10);
    expect(r.height).toBe(12);
    expect(r.total).toBe(120);
    expect(r.differing).toBe(20);
    const w = diffRgba(solid(10, 10), solid(12, 10));
    expect(w.differing).toBe(20);
  });
});

describe("parity diff — masks", () => {
  it("a masked rectangle is not counted, neither as different nor in the total it is a share of", () => {
    const a = solid(10, 10);
    const b = paint(solid(10, 10), 0, 0, 10, 4, [0, 0, 0, 255]); // 40 different pixels
    const unmasked = diffRgba(a, b);
    expect(unmasked.ratio).toBeCloseTo(0.4);
    const masked = diffRgba(a, b, { masks: [{ x: 0, y: 0, w: 10, h: 4 }] });
    expect(masked).toMatchObject({ masked: 40, counted: 60, differing: 0, ratio: 0 });
  });

  it("only the part under the mask is left out", () => {
    const a = solid(10, 10);
    const b = paint(solid(10, 10), 0, 0, 10, 4, [0, 0, 0, 255]);
    const r = diffRgba(a, b, { masks: [{ x: 0, y: 0, w: 10, h: 2 }] });
    expect(r.masked).toBe(20);
    expect(r.differing).toBe(20);
    expect(r.ratio).toBeCloseTo(20 / 80);
  });

  it("masks are clipped to the canvas, overlapping masks count once, fractions round outwards", () => {
    const g = maskGrid(5, 5, [{ x: -3, y: -3, w: 5, h: 5 }, { x: 1, y: 1, w: 10, h: 10 }, { x: 0.4, y: 4.2, w: 0.2, h: 0.2 }]);
    // first: x 0..2,y 0..2 → 4 px · second: x 1..4,y 1..4 → 16 px · overlap x 1,y 1 → 1 px · third: (0,4) → 1 px
    expect(g.reduce((s, v) => s + v, 0)).toBe(4 + 16 - 1 + 1);
    expect(g[0]).toBe(1);
    expect(g[4 * 5 + 0]).toBe(1);
    expect(g[0 * 5 + 4]).toBe(0);
  });

  it("a mask can cover the part where one image has no pixels at all", () => {
    const r = diffRgba(solid(10, 10), solid(10, 14), { masks: [{ x: 0, y: 10, w: 10, h: 4 }] });
    expect(r.differing).toBe(0);
    expect(r.counted).toBe(100);
  });

  it("everything masked counts nothing and the ratio is 0, not NaN", () => {
    const r = diffRgba(solid(3, 3), solid(3, 3, [0, 0, 0, 255]), { masks: [{ x: 0, y: 0, w: 3, h: 3 }] });
    expect(r.counted).toBe(0);
    expect(r.ratio).toBe(0);
  });
});

describe("parity diff — the picture of the difference and the threshold", () => {
  it("red where it differs, grey where it is masked, a faint copy where it is equal", () => {
    const a = solid(3, 1, [0, 0, 0, 255]);
    const b = paint(solid(3, 1, [0, 0, 0, 255]), 1, 0, 1, 1, [255, 255, 255, 255]);
    const r = diffRgba(a, b, { masks: [{ x: 2, y: 0, w: 1, h: 1 }] });
    const px = (i: number) => [...r.diff.subarray(i * 4, i * 4 + 4)];
    expect(px(0)).toEqual([255 - Math.round(255 * 0.25), 255 - Math.round(255 * 0.25), 255 - Math.round(255 * 0.25), 255]); // equal
    expect(px(1)).toEqual([235, 40, 60, 255]); // different
    expect(px(2)).toEqual([160, 160, 160, 255]); // masked
  });

  it("the threshold is 2 %: exactly 2 % passes, more does not", () => {
    expect(THRESHOLD).toBe(0.02);
    const a = solid(10, 10);
    const two = diffRgba(a, paint(solid(10, 10), 0, 0, 2, 1, [0, 0, 0, 255]));
    expect(two.ratio <= THRESHOLD).toBe(true);
    const three = diffRgba(a, paint(solid(10, 10), 0, 0, 3, 1, [0, 0, 0, 255]));
    expect(three.ratio <= THRESHOLD).toBe(false);
  });
});

describe("parity diff — sub-pixel forgiveness (radius)", () => {
  /** a white image with a black vertical line at column `x` */
  const line = (x: number) => paint(solid(20, 10), x, 0, 1, 10, [0, 0, 0, 255]);

  it("a line that sits one pixel elsewhere is equal with radius 1, different strictly", () => {
    const strict = diffRgba(line(5), line(6));
    expect(strict.differing).toBe(20);
    const soft = diffRgba(line(5), line(6), { radius: 1 });
    expect(soft.differing).toBe(0);
    expect(soft.strictRatio).toBeCloseTo(0.1);
  });

  it("a line three pixels away is not forgiven", () => {
    expect(diffRgba(line(5), line(8), { radius: 1 }).differing).toBe(20);
  });

  it("a line that exists in one image only is not forgiven, whichever image has it", () => {
    const empty = solid(20, 10);
    expect(diffRgba(line(5), empty, { radius: 1 }).differing).toBe(10);
    expect(diffRgba(empty, line(5), { radius: 1 }).differing).toBe(10);
  });

  it("a block that is longer in one image is punished even with the radius", () => {
    const r = diffRgba(solid(10, 10), solid(10, 12), { radius: 1 });
    expect(r.differing).toBe(20);
  });
});
