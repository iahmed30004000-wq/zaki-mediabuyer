/** LANE W1-scene-env — the pure parts of the scene: where the trees and lamps stand, and what a room's sign says. */
import { describe, expect, it } from "vitest";
import { MW, U, mapLayout, sectionsFor, wx, wz } from "@/core/world-map";
import { HALF_W, labelPlacements, lampPlacements, rowZs, streetSlab, treePlacements } from "@/components/ui/world/env/place";
import { SIGN_PLATE, SIGN_TEXT, signMode, signSignature } from "@/components/ui/world/env/sign-mode";

const KEYS = ["orders", "workspace", "landing", "replies", "videobank", "mediabuyer", "sheets", "drive", "email", "fbgroups", "mine"];
const L = mapLayout(sectionsFor(KEYS));
const mapW = MW * U;
const mapH = L.H * U;

describe("trees and lamps", () => {
  it("are the same every time for the same layout", () => {
    expect(treePlacements(L)).toEqual(treePlacements(mapLayout(sectionsFor(KEYS))));
    expect(lampPlacements(L)).toEqual(lampPlacements(mapLayout(sectionsFor(KEYS))));
  });
  it("stand on the grass beside the street, inside the ground", () => {
    for (const t of treePlacements(L)) {
      expect(Math.abs(t.x)).toBeGreaterThan(HALF_W);
      expect(Math.abs(t.x)).toBeLessThan(mapW / 2 + 3);
      expect(t.z).toBeGreaterThan(wz(L.home.y + L.home.h));
      expect(t.z).toBeLessThan(mapH + 3.5);
      expect(t.s).toBeGreaterThan(0);
    }
    for (const l of lampPlacements(L)) {
      expect(Math.abs(l.x)).toBeLessThanOrEqual(HALF_W);
      expect(l.z).toBeGreaterThan(0);
      expect(l.z).toBeLessThan(mapH + 4);
    }
  });
  it("come two a row, seven units apart,", () => {
    const zs = rowZs(L);
    expect(zs.length).toBeGreaterThan(2);
    expect(zs[1]! - zs[0]!).toBeCloseTo(7);
    expect(treePlacements(L)).toHaveLength(zs.length * 2);
    expect(lampPlacements(L)).toHaveLength(zs.length * 2);
    expect(treePlacements(mapLayout([])).length).toBeLessThanOrEqual(treePlacements(L).length);
  });
});

describe("streets and labels", () => {
  it("a street slab lies under the door of each room, inside the map", () => {
    for (const k of Object.keys(L.rooms)) {
      const s = streetSlab(L, k)!;
      expect(s.x - s.w / 2).toBeGreaterThanOrEqual(-mapW / 2 - 0.5);
      expect(s.x + s.w / 2).toBeLessThanOrEqual(mapW / 2 + 0.5);
      expect(s.z).toBe(wz(L.rooms[k]!.cy));
    }
    expect(streetSlab(L, "nope")).toBeNull();
  });
  it("one label for each section, at its row", () => {
    const ls = labelPlacements(L);
    expect(ls.map((l) => l.title)).toEqual(L.labels.map((l) => l.title));
    expect(ls[0]!.x).toBeCloseTo(wx(MW - 12) - 2.4);
    ls.forEach((l) => expect(l.z).toBeLessThan(mapH));
  });
});

describe("the sign", () => {
  it("says the link is cut in an outage and back after a fix, else normal", () => {
    expect(signMode("outage")).toBe("outage");
    expect(signMode("fix")).toBe("fix");
    expect(signMode("working")).toBe("normal");
    expect(signMode("idle")).toBe("normal");
  });
  it("uses the words of the mockup, word for word", () => {
    expect(SIGN_TEXT.outage).toBe("⚡ انقطعت الوصلة");
    expect(SIGN_TEXT.fix).toBe("✓ رجعت الوصلة");
    expect(SIGN_PLATE.outage).not.toBe(SIGN_PLATE.fix);
  });
  it("is painted again only when the name, the logo, the icon or the colour changes", () => {
    const a = signSignature("الطلبات", null, "Package", "#F2994A");
    expect(signSignature("الطلبات", null, "Package", "#F2994A")).toBe(a);
    expect(signSignature("الطلبات", "/api/world/files/x.png", "Package", "#F2994A")).not.toBe(a);
    expect(signSignature("طلبات", null, "Package", "#F2994A")).not.toBe(a);
    expect(signSignature("الطلبات", null, "Truck", "#F2994A")).not.toBe(a);
  });
});
