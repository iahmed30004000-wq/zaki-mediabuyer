/**
 * WORLD · W1 — the office room: the pieces stand inside it, nobody's way to the door crosses a piece, and the anchors the other modules use are where they should be. Pure (no WebGL).
 */
import { describe, expect, it } from "vitest";
import { U, doorPt, mapLayout, sectionsFor, wx, wz } from "@/core/world-map";
import { DESK_COUNT, crossedOnTheWay, homePlan, homeSpot, segmentHits, type Box2 } from "@/components/ui/world/home/layout";

const L = mapLayout(sectionsFor(["orders", "workspace", "landing", "sheets", "telegram"]));
const P = homePlan(L);

describe("the office plan", () => {
  it("is the home rect of the map, in world units", () => {
    expect(P.x).toBeCloseTo(wx(L.home.x + L.home.w / 2));
    expect(P.z).toBeCloseTo(wz(L.home.y + L.home.h / 2));
    expect(P.w).toBeCloseTo(L.home.w * U);
    expect(P.d).toBeCloseTo(L.home.h * U);
  });
  it("keeps every piece inside the room", () => {
    const l = P.x - P.w / 2;
    const r = P.x + P.w / 2;
    const b = P.z - P.d / 2;
    const f = P.z + P.d / 2;
    for (const bx of P.blocks) {
      expect(bx.x0, bx.name).toBeGreaterThanOrEqual(l);
      expect(bx.x1, bx.name).toBeLessThanOrEqual(r);
      expect(bx.z0, bx.name).toBeGreaterThanOrEqual(b);
      expect(bx.z1, bx.name).toBeLessThanOrEqual(f);
    }
    for (const t of [P.tv, ...P.monitors, P.sign]) {
      expect(t.x).toBeGreaterThan(l);
      expect(t.x).toBeLessThan(r);
    }
  });
  it("has three desks in a row facing the wall, evenly spaced, with a monitor on each", () => {
    expect(P.desks).toHaveLength(DESK_COUNT);
    expect(P.monitors).toHaveLength(DESK_COUNT);
    P.desks.forEach((d, i) => {
      expect(d.z).toBeCloseTo(P.z - P.d / 2 + 2.2);
      if (i) expect(d.x - P.desks[i - 1]!.x).toBeCloseTo(4.6);
      expect(P.monitors[i]!.x).toBeCloseTo(d.x);
    });
  });
  it("no two pieces overlap each other", () => {
    for (let i = 0; i < P.blocks.length; i++)
      for (let j = i + 1; j < P.blocks.length; j++) {
        const a = P.blocks[i]!;
        const c = P.blocks[j]!;
        const overlap = a.x0 < c.x1 && c.x0 < a.x1 && a.z0 < c.z1 && c.z0 < a.z1;
        expect(overlap, `${a.name} / ${c.name}`).toBe(false);
      }
  });
  it("the TV hangs where the middle window would be, and the windows leave its place", () => {
    expect(P.windows).toHaveLength(4);
    expect(P.windows.some((w) => Math.abs(w - P.tv.x) < 1)).toBe(false);
  });
});

describe("the way out", () => {
  it("nobody sitting in the office crosses a piece on the way to the door (twelve places)", () => {
    for (let i = 0; i < 12; i++) expect(crossedOnTheWay(L, P, i), `place ${i}`).toEqual([]);
  });
  it("a place in the office is inside the room and in front of the desks", () => {
    for (let i = 0; i < 12; i++) {
      const s = homeSpot(L, i);
      expect(s.x).toBeGreaterThan(P.x - P.w / 2);
      expect(s.x).toBeLessThan(P.x + P.w / 2);
      expect(s.y).toBeGreaterThan(P.desks[0]!.z + 1.1);
      expect(s.y).toBeLessThan(P.z + P.d / 2);
    }
  });
  it("sees a piece in the way", () => {
    const bx: Box2 = { name: "x", x0: -1, x1: 1, z0: 4, z1: 6 };
    expect(segmentHits({ x: 0, y: 0 }, { x: 0, y: 10 }, bx)).toBe(true);
    expect(segmentHits({ x: 3, y: 0 }, { x: 3, y: 10 }, bx)).toBe(false);
    expect(segmentHits({ x: -3, y: 0 }, { x: 3, y: 10 }, bx)).toBe(true);
    expect(segmentHits({ x: 0, y: 0 }, { x: 0, y: 3 }, bx)).toBe(false);
  });
});

describe("the anchors", () => {
  it("door is the lane in front of the office door, the one the walkers use", () => {
    const d = doorPt(L, "home");
    expect(P.anchors.door).toEqual({ x: wx(d.x), y: 0, z: wz(d.y) });
    expect(P.anchors.door.z).toBeGreaterThan(P.z + P.d / 2);
  });
  it("home is the centre of the office, on the floor", () => {
    expect(P.anchors.home.x).toBeCloseTo(P.x);
    expect(P.anchors.home.z).toBeCloseTo(P.z);
  });
  it("steam rises over the coffee machine at the bar's end", () => {
    const s = P.anchors.steam;
    expect(s.x).toBeCloseTo(P.x - P.w / 2 + 1.6);
    expect(s.z).toBeCloseTo(P.z + P.d / 2 - 1.2);
    expect(s.y).toBeGreaterThan(1.65);
    expect(s.x).toBeGreaterThan(P.bar.x - 1.3);
    expect(s.x).toBeLessThan(P.bar.x + 1.3);
  });
});
