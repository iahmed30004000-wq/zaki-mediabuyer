import { describe, expect, it } from "vitest";
import { fitHeight } from "@/lib/world-image";

describe("fitHeight", () => {
  it("keeps the shape and brings the height down to the limit", () => {
    expect(fitHeight(2000, 1000)).toEqual({ w: 1024, h: 512 });
    expect(fitHeight(1000, 2000)).toEqual({ w: 256, h: 512 });
    expect(fitHeight(1000, 1000, 256)).toEqual({ w: 256, h: 256 });
  });
  it("never makes a small picture bigger", () => {
    expect(fitHeight(100, 50)).toEqual({ w: 100, h: 50 });
    expect(fitHeight(512, 512)).toEqual({ w: 512, h: 512 });
    expect(fitHeight(4000, 300)).toEqual({ w: 4000, h: 300 });
  });
  it("gives whole pixels, never below 1", () => {
    expect(fitHeight(1, 5000)).toEqual({ w: 1, h: 512 });
    const r = fitHeight(1001, 3003);
    expect(Number.isInteger(r.w) && Number.isInteger(r.h)).toBe(true);
    expect(r.h).toBe(512);
  });
  it("does not break on nonsense", () => {
    expect(fitHeight(0, 0)).toEqual({ w: 1, h: 1 });
    expect(fitHeight(Number.NaN, 10)).toEqual({ w: 1, h: 1 });
    expect(fitHeight(10, 10, 0)).toEqual({ w: 1, h: 1 });
  });
});
