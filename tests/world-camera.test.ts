/**
 * WORLD · W1-camera-input — the camera's maths: zoom limits, the pitch that lowers as you zoom in (the mockup's formula), the pan clamped to the map, drag → pan, pinch → zoom, tap vs drag, easing, reduced motion.
 */
import { describe, expect, it } from "vitest";
import {
  TAP_SLOP,
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  cameraPose,
  clampPan,
  clampZoom,
  distFor,
  driftAt,
  easeStep,
  easeView,
  homeView,
  isTap,
  panByDrag,
  panLimits,
  pinchZoom,
  pitchFor,
  roomView,
  sunPose,
  wheelFactor,
} from "@/core/world-camera";
import { mapLayout, sectionsFor, U, wz } from "@/core/world-map";

const L = mapLayout(sectionsFor(["orders", "workspace", "landing", "replies", "sheets", "drive", "telegram"]));

describe("zoom", () => {
  it("is kept between 0.6 and 3, and a bad number is the default", () => {
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(1.2)).toBe(1.2);
    expect(clampZoom(NaN)).toBe(ZOOM_DEFAULT);
    expect(ZOOM_DEFAULT).toBe(1.75);
  });
  it("a wheel notch: up zooms in ×1.1, down out ×0.9", () => {
    expect(wheelFactor(-100)).toBe(1.1);
    expect(wheelFactor(100)).toBe(0.9);
  });
  it("a pinch follows the fingers and stays in the limits; a broken one changes nothing", () => {
    expect(pinchZoom(1.75, 100, 200)).toBeCloseTo(3);
    expect(pinchZoom(1.75, 100, 50)).toBeCloseTo(0.875);
    expect(pinchZoom(1.75, 100, 1000)).toBe(ZOOM_MAX);
    expect(pinchZoom(1.75, 0, 50)).toBe(1.75);
    expect(pinchZoom(1.75, 100, 0)).toBe(1.75);
  });
});

describe("pitch (the mockup's formula)", () => {
  it("lowers as you zoom in: height share .86 − .16 × (zoom − 1), never under .46", () => {
    expect(pitchFor(1)).toBeCloseTo(0.86);
    expect(pitchFor(1.75)).toBeCloseTo(0.74);
    expect(pitchFor(3)).toBeCloseTo(0.54);
    expect(pitchFor(0.6)).toBeCloseTo(0.924);
    expect(pitchFor(1.75)).toBeLessThan(pitchFor(1));
    expect(pitchFor(3)).toBeLessThan(pitchFor(1.75));
    expect(pitchFor(ZOOM_MAX)).toBeGreaterThanOrEqual(0.46);
  });
  it("the distance is 36 / zoom; the camera stands at height dist × pitch and dist × .86 behind", () => {
    expect(distFor(1.75)).toBeCloseTo(36 / 1.75);
    const p = cameraPose({ x: 3, z: 20, zoom: 2 }, 0, true);
    expect(p.position[0]).toBe(3);
    expect(p.position[1]).toBeCloseTo(18 * pitchFor(2));
    expect(p.position[2]).toBeCloseTo(20 + 18 * 0.86);
    expect(p.target).toEqual([3, 0, 19]);
  });
});

describe("the pan", () => {
  it("is kept on the map: ±14 sideways, from 4 to the end of the street", () => {
    const l = panLimits(L);
    expect(l).toEqual({ minX: -14, maxX: 14, minZ: 4, maxZ: L.H * U });
    expect(clampPan(L, -99, -99)).toEqual({ x: -14, z: 4 });
    expect(clampPan(L, 99, 999)).toEqual({ x: 14, z: L.H * U });
    expect(clampPan(L, 2, 30)).toEqual({ x: 2, z: 30 });
    expect(clampPan(L, NaN, NaN)).toEqual({ x: 0, z: 4 });
  });
  it("a drag moves the ground with the finger, slower the closer the zoom, and never off the map", () => {
    const a = panByDrag(L, { x: 0, z: 20 }, 100, 0, 1);
    expect(a.x).toBeCloseTo(-6);
    const b = panByDrag(L, { x: 0, z: 20 }, 100, 0, 3);
    expect(b.x).toBeCloseTo(-2);
    expect(panByDrag(L, { x: 0, z: 20 }, 0, 100, 1).z).toBeCloseTo(14);
    expect(panByDrag(L, { x: 10, z: 20 }, -9999, 0, 1).x).toBe(14);
  });
  it("home is the middle of the office at the default zoom", () => {
    const h = homeView(L);
    expect(h).toEqual({ x: 0, z: wz(L.home.y + L.home.h / 2) + 2, zoom: 1.75 });
  });
  it("flying to a room keeps it on the map and comes close enough to see it", () => {
    expect(roomView(L, { x: 99, z: 20 }, 2).x).toBe(14);
    expect(roomView(L, { x: 1, z: 20 }, 0.7).zoom).toBe(ZOOM_DEFAULT);
    expect(roomView(L, { x: 1, z: 20 }, 2.5).zoom).toBe(2.5);
  });
});

describe("taps", () => {
  it("a pointer that moved 8 px or less is a tap; more is a drag; a pinch is never a tap", () => {
    expect(isTap(0, false)).toBe(true);
    expect(isTap(TAP_SLOP, false)).toBe(true);
    expect(isTap(TAP_SLOP + 1, false)).toBe(false);
    expect(isTap(0, true)).toBe(false);
  });
});

describe("easing and reduced motion", () => {
  it("moves towards the target and never past it", () => {
    let v = 0;
    for (let i = 0; i < 20; i++) {
      const n = easeStep(v, 10, 1 / 60, 6);
      expect(n).toBeGreaterThan(v);
      expect(n).toBeLessThanOrEqual(10);
      v = n;
    }
    expect(easeStep(0, 10, 0, 6)).toBe(0);
    expect(easeStep(9.99999, 10, 1 / 60, 6)).toBe(10);
  });
  it("is the same speed at 30 and 60 frames a second", () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = easeStep(a, 10, 1 / 60, 6);
    let b = 0;
    for (let i = 0; i < 30; i++) b = easeStep(b, 10, 1 / 30, 6);
    expect(a).toBeCloseTo(b, 6);
  });
  it("reduced motion: no easing, no drift", () => {
    expect(easeStep(0, 10, 1 / 60, 6, true)).toBe(10);
    expect(easeView({ x: 0, z: 0, zoom: 1 }, { x: 5, z: 6, zoom: 2 }, 1 / 60, true)).toEqual({ x: 5, z: 6, zoom: 2 });
    expect(driftAt(10, true)).toBe(0);
    expect(Math.abs(driftAt(10, false))).toBeLessThanOrEqual(1.2);
    expect(driftAt(Math.PI / 2 / 0.12, false)).toBeCloseTo(1.2);
  });
  it("the sun follows where the camera looks", () => {
    expect(sunPose({ x: 2, z: 30 })).toEqual({ position: [-16, 40, 50], target: [2, 0, 30] });
  });
});
