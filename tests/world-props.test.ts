/**
 * WORLD · W3 room props — the LED / lamp / panel-LED state per phase (pure) and where everything stands.
 */
import { describe, expect, it } from "vitest";
import { mapLayout, sectionsFor } from "@/core/world-map";
import type { RoomPhase } from "@/core/world-state";
import { bulbAt, boxOf, deskAt, ledAt, ledPositions, panelAt, poleAt, rackAt, rackSize, stationAt, stationHalf, STATION_COUNT } from "@/components/ui/world/props/place";
import { LED_COUNT, RED, GREEN, WARM, ledOn, ledState, lampState, panelLedState, seedOf, toneGlow } from "@/components/ui/world/props/state";

const keys = ["orders", "workspace", "landing", "replies", "sheets", "drive", "telegram", "mine-1"];
const L = mapLayout(sectionsFor(keys));
const times = Array.from({ length: 200 }, (_, n) => n * 0.073);
const lit = (p: RoomPhase, t: number, seed = 0) => Array.from({ length: LED_COUNT }, (_, i) => ledOn(p, i, t, seed)).filter(Boolean).length;
const mean = (p: RoomPhase) => times.reduce((a, t) => a + lit(p, t), 0) / times.length;
const flips = (p: RoomPhase, i: number, dt: number) => {
  let n = 0;
  let prev = ledOn(p, i, 0);
  for (let t = dt; t < 10; t += dt) {
    const c = ledOn(p, i, t);
    if (c !== prev) n++;
    prev = c;
  }
  return n;
};
const peak = (p: RoomPhase) => Math.max(...times.flatMap((t) => Array.from({ length: LED_COUNT }, (_, i) => ledState(p, i, t).intensity)));

describe("the rack LEDs", () => {
  it("is a pure function of (phase, index, time)", () => {
    for (const p of ["idle", "working", "outage", "fix"] as RoomPhase[])
      for (let i = 0; i < LED_COUNT; i++) expect(ledState(p, i, 3.3, 1.2)).toEqual(ledState(p, i, 3.3, 1.2));
  });
  it("outage: every LED is red, flashing, and neighbours alternate", () => {
    for (const t of times) for (let i = 0; i < LED_COUNT; i++) expect(ledState("outage", i, t).color).toBe(RED);
    expect(ledOn("outage", 0, 0.01)).not.toBe(ledOn("outage", 1, 0.01));
    expect(ledOn("outage", 0, 0.01)).not.toBe(ledOn("outage", 0, 0.01 + 1 / 6));
  });
  it("fix: all green and steady", () => {
    for (const t of times) for (let i = 0; i < LED_COUNT; i++) expect(ledState("fix", i, t)).toEqual({ color: GREEN, intensity: 1.3 });
  });
  it("working blinks fast and bright, idle is slow and dim", () => {
    expect(mean("working")).toBeGreaterThan(mean("idle") + 3);
    expect(flips("working", 2, 0.01)).toBeGreaterThan(flips("idle", 2, 0.01) * 5);
    expect(peak("idle")).toBeLessThan(peak("working"));
  });
  it("still picture at t = 0 (reduced motion): the same twelve LEDs every time", () => {
    expect(ledState("working", 3, 0, 0.5)).toEqual(ledState("working", 3, 0, 0.5));
  });
  it("two rooms do not blink in step (the seed is per room)", () => {
    expect(seedOf("orders")).not.toBe(seedOf("sheets"));
    expect(seedOf("orders")).toBeGreaterThanOrEqual(0);
    const a = Array.from({ length: LED_COUNT }, (_, i) => ledOn("working", i, 1.234, seedOf("orders")));
    const b = Array.from({ length: LED_COUNT }, (_, i) => ledOn("working", i, 1.234, seedOf("sheets")));
    expect(a).not.toEqual(b);
  });
});

describe("the lamp and the panel LED", () => {
  it("working: on, in the desk's colour; no desk colour: the warm white", () => {
    expect(lampState("working", "#35C9A8")).toEqual({ color: "#35C9A8", intensity: 1.4 });
    expect(lampState("working", null).color).toBe(WARM);
  });
  it("idle is low, outage is off, fix is on", () => {
    expect(lampState("idle", null).intensity).toBeGreaterThan(0);
    expect(lampState("idle", null).intensity).toBeLessThan(lampState("working", null).intensity);
    expect(lampState("outage", "#35C9A8").intensity).toBe(0);
    expect(lampState("fix", null).intensity).toBe(1.4);
  });
  it("the panel LED: green with power, red and flashing in an outage", () => {
    expect(panelLedState("working", 1).color).toBe("#20C98A");
    expect(panelLedState("fix", 1).color).toBe("#20C98A");
    const seen = new Set(times.map((t) => panelLedState("outage", t).color));
    expect(seen.has(RED)).toBe(true);
    expect(seen.size).toBe(2);
  });
  it("the six desk tones give six colours, and an odd tone falls back to the first", () => {
    expect(new Set([1, 2, 3, 4, 5, 6].map(toneGlow)).size).toBe(6);
    expect(toneGlow(0)).toBe(toneGlow(1));
    expect(toneGlow(9)).toBe(toneGlow(1));
  });
});

describe("placement", () => {
  const inside = (b: { x: number; z: number; w: number; d: number }, p: { x: number; z: number }, mx = 0, mz = 0) =>
    p.x - mx >= b.x - b.w / 2 && p.x + mx <= b.x + b.w / 2 && p.z - mz >= b.z - b.d / 2 && p.z + mz <= b.z + b.d / 2;
  it("every room's rack, lamp, panel, desk and the three stations stand inside it; the pole is behind the back wall", () => {
    for (const k of keys) {
      const b = boxOf(L, k)!;
      expect(b).toBeTruthy();
      expect(inside(b, rackAt(b), rackSize.w / 2, rackSize.d / 2)).toBe(true);
      expect(inside(b, deskAt(b), 0.95, 0.45)).toBe(true);
      expect(inside(b, bulbAt(b))).toBe(true);
      expect(inside(b, panelAt(b), 0.22, 0.05)).toBe(true);
      for (const p of ledPositions(b)) expect(inside(b, p)).toBe(true);
      for (let i = 0; i < STATION_COUNT; i++) expect(inside(b, stationAt(L, k, i), stationHalf.w, stationHalf.d + 0.14)).toBe(true);
      const pole = poleAt(b);
      expect(pole.z).toBeLessThan(b.z - b.d / 2);
      expect(pole.x).toBeGreaterThan(b.x - b.w / 2);
      expect(pole.x).toBeLessThan(b.x + b.w / 2);
    }
  });
  it("twelve LEDs, four to a row, all on the rack's face", () => {
    const b = boxOf(L, "orders")!;
    expect(ledPositions(b)).toHaveLength(12);
    const r = rackAt(b);
    for (const p of ledPositions(b)) {
      expect(Math.abs(p.x - r.x)).toBeLessThan(rackSize.w / 2);
      expect(p.y).toBeGreaterThan(0.7);
      expect(p.y).toBeLessThan(0.7 + rackSize.h);
      expect(p.z).toBeGreaterThan(r.z);
    }
    expect(ledAt(b, 0).y).toBe(ledAt(b, 3).y);
    expect(ledAt(b, 4).y).toBeGreaterThan(ledAt(b, 3).y);
  });
  it("the three stations do not overlap each other, and keep clear of the rack", () => {
    for (const k of keys) {
      const b = boxOf(L, k)!;
      const s = [0, 1, 2].map((i) => stationAt(L, k, i));
      for (let i = 1; i < 3; i++) expect(s[i]!.x - s[i - 1]!.x).toBeGreaterThan(stationHalf.w * 2);
      for (const p of s) expect(p.z - stationHalf.d).toBeGreaterThan(rackAt(b).z + rackSize.d / 2);
    }
  });
  it("a room that is not on the map has no box", () => {
    expect(boxOf(L, "nope")).toBeNull();
  });
});
