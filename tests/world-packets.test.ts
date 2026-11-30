/**
 * WORLD · W3 — data packets, steam, sway: the once-only playing of real events, the flight as a function of progress, the steam as a function of time.
 */
import { describe, expect, it } from "vitest";
import { WORLD_EVENT_MAX_AGE_S } from "@/core/world";
import { mapLayout, sectionsFor, wx, wz } from "@/core/world-map";
import { PACKET_PLAY_WINDOW_S, PLAYED_CAP, ageSeconds, refMsOf, takeNewPackets } from "@/components/ui/world/packets/play";
import { PACKET_Y0, PACKET_Y1, PULSE_LEN_S, PULSE_RISE_S, arcHeight, flightDuration, flightOpacity, flightPath, flightPosition, pathLength, pulseLevel } from "@/components/ui/world/packets/flight";
import { STEAM_ALPHA, STEAM_N, STEAM_RISE, fillSteam, steamAlpha, steamPhase, steamPosition, swayAngles } from "@/components/ui/world/packets/steam";

const NOW = Date.parse("2026-11-30T10:00:00.000Z");
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();
const pk = (id: string, s: number) => ({ id, at: ago(s) });

describe("which packets play", () => {
  it("plays a fresh packet once, by id", () => {
    const played = new Set<string>();
    expect(takeNewPackets([pk("a", 3)], played, NOW).map((p) => p.id)).toEqual(["a"]);
    expect(takeNewPackets([pk("a", 3)], played, NOW)).toEqual([]);
    expect(takeNewPackets([pk("a", 3), pk("b", 1)], played, NOW).map((p) => p.id)).toEqual(["b"]);
  });

  it("never replays the past as fresh: the first snapshot plays only the last 12 s", () => {
    const played = new Set<string>();
    const first = takeNewPackets([pk("old", 25), pk("edge", PACKET_PLAY_WINDOW_S + 0.5), pk("ok", 11), pk("now", 0)], played, NOW);
    expect(first.map((p) => p.id)).toEqual(["ok", "now"]);
    // an old one is remembered: it does not fly later, even when the next snapshot still lists it
    expect(takeNewPackets([pk("old", 28), pk("ok", 14)], played, NOW + 3000)).toEqual([]);
  });

  it("the window can never be wider than the event age limit", () => {
    expect(takeNewPackets([pk("x", WORLD_EVENT_MAX_AGE_S - 1)], new Set(), NOW, 999)).toHaveLength(1);
    expect(takeNewPackets([pk("y", WORLD_EVENT_MAX_AGE_S + 1)], new Set(), NOW, 999)).toEqual([]);
  });

  it("ignores a broken date and a stamp from the far future, and plays oldest first", () => {
    const played = new Set<string>();
    const out = takeNewPackets([{ id: "bad", at: "soon" }, pk("future", -60), pk("b", 2), pk("a", 6)], played, NOW);
    expect(out.map((p) => p.id)).toEqual(["a", "b"]);
    expect(played.has("bad")).toBe(true);
  });

  it("counts the same id once inside one snapshot", () => {
    expect(takeNewPackets([pk("a", 1), pk("a", 1)], new Set(), NOW)).toHaveLength(1);
  });

  it("keeps the remembered ids bounded", () => {
    const played = new Set<string>();
    takeNewPackets(Array.from({ length: PLAYED_CAP + 50 }, (_, i) => pk(`p${i}`, 40)), played, NOW);
    expect(played.size).toBe(PLAYED_CAP);
    expect(played.has("p0")).toBe(false);
    expect(played.has(`p${PLAYED_CAP + 49}`)).toBe(true);
  });

  it("reads time from the snapshot, not the phone", () => {
    expect(ageSeconds(ago(5), NOW)).toBeCloseTo(5);
    expect(ageSeconds("nope", NOW)).toBeNull();
    expect(refMsOf("2026-11-30T10:00:00.000Z", 1)).toBe(NOW);
    expect(refMsOf("garbage", 123)).toBe(123);
  });
});

describe("the flight", () => {
  const L = mapLayout(sectionsFor(["orders", "workspace", "landing", "replies"]));
  const from = { x: wx(L.rooms.orders!.x + L.rooms.orders!.w / 2), z: wz(L.rooms.orders!.y + L.rooms.orders!.h / 2) };
  const to = { x: wx(L.home.x + L.home.w / 2), z: wz(L.home.y + L.home.h / 2) };

  it("goes room → its door → the lane → the office door → the office", () => {
    const p = flightPath(L, "orders", from, to);
    expect(p[0]).toEqual(from);
    expect(p[p.length - 1]).toEqual(to);
    expect(p.length).toBeGreaterThanOrEqual(3);
    expect(pathLength(p)).toBeGreaterThan(0);
  });

  it("an unknown room is a straight line", () => {
    expect(flightPath(L, "nope", from, to)).toEqual([from, to]);
  });

  it("starts at the room, ends at the office, at an even speed along the way", () => {
    const p = flightPath(L, "workspace", from, to);
    const a = flightPosition(p, 0, 4);
    const b = flightPosition(p, 1, 4);
    expect([a.x, a.z]).toEqual([p[0]!.x, p[0]!.z]);
    expect(a.y).toBeCloseTo(PACKET_Y0);
    expect([b.x, b.z]).toEqual([to.x, to.z]);
    expect(b.y).toBeCloseTo(PACKET_Y1);
    const mid = flightPosition(p, 0.5, 4);
    expect(mid.y).toBeCloseTo((PACKET_Y0 + PACKET_Y1) / 2 + 4);
    // the arc peaks mid-way and the position is clamped outside 0..1
    expect(flightPosition(p, 0.25, 4).y).toBeLessThan(mid.y);
    expect(flightPosition(p, 9, 4)).toEqual(b);
    expect(flightPosition(p, -1, 4)).toEqual(a);
    // even speed: the way walked in the first half equals half the way
    const walked = (e: number) => {
      const pts = [p[0]!];
      const n = 400;
      for (let i = 1; i <= n; i++) pts.push(flightPosition(p, (e * i) / n, 0));
      return pathLength(pts.map((q) => ({ x: q.x, z: q.z })));
    };
    expect(Math.abs(walked(0.5) / (pathLength(p) / 2) - 1)).toBeLessThan(0.02);
  });

  it("copes with an empty or single-point path", () => {
    expect(flightPosition([], 0.5, 2).x).toBe(0);
    expect(flightPosition([{ x: 3, z: 4 }], 0.5, 2)).toMatchObject({ x: 3, z: 4 });
  });

  it("fades in, holds, fades out, and is nothing at both ends", () => {
    expect(flightOpacity(0)).toBe(0);
    expect(flightOpacity(1)).toBe(0);
    expect(flightOpacity(0.05)).toBeCloseTo(0.5);
    expect(flightOpacity(0.5)).toBe(1);
    expect(flightOpacity(0.9)).toBeCloseTo(0.5);
    expect(flightOpacity(-1)).toBe(0);
    expect(flightOpacity(2)).toBe(0);
  });

  it("the light at the office rises fast and falls to nothing", () => {
    expect(pulseLevel(0)).toBe(0);
    expect(pulseLevel(PULSE_RISE_S)).toBeCloseTo(1);
    expect(pulseLevel(PULSE_RISE_S / 2)).toBeCloseTo(0.5);
    expect(pulseLevel(0.5)).toBeLessThan(pulseLevel(0.2));
    expect(pulseLevel(PULSE_LEN_S)).toBe(0);
    expect(pulseLevel(-1)).toBe(0);
  });

  it("a farther room takes longer, within bounds", () => {
    expect(flightDuration(0)).toBe(1.4);
    expect(flightDuration(30)).toBeGreaterThan(flightDuration(10));
    expect(flightDuration(1000)).toBe(3.4);
    expect(arcHeight(1000)).toBe(7);
    expect(arcHeight(0)).toBe(3);
  });
});

describe("steam and sway", () => {
  const base = { x: 1, y: 2, z: 3 };

  it("each wisp rises with time and starts again at the bottom", () => {
    expect(steamPhase(0, 14, 0)).toBe(0);
    expect(steamPhase(7, 14, 0)).toBeCloseTo(0.5);
    const a = steamPosition(0, 14, 0, base);
    expect(a).toEqual({ x: base.x, y: base.y, z: base.z + 0.06 * 0 });
    const t1 = steamPosition(3, 14, 0.5, base).y;
    const t2 = steamPosition(3, 14, 1, base).y;
    expect(t2).toBeGreaterThan(t1);
    for (let i = 0; i < 14; i++) for (const t of [0, 0.37, 1.9, 123.4]) {
      const q = steamPosition(i, 14, t, base);
      expect(q.y).toBeGreaterThanOrEqual(base.y);
      expect(q.y).toBeLessThanOrEqual(base.y + STEAM_RISE + 1e-9);
      expect(Math.abs(q.x - base.x)).toBeLessThanOrEqual(0.08);
      expect(Math.abs(q.z - base.z)).toBeLessThanOrEqual(0.06);
    }
  });

  it("is periodic and never negative in time", () => {
    const rate = 0.45;
    expect(steamPhase(2, 14, 1 / rate)).toBeCloseTo(steamPhase(2, 14, 0));
    expect(steamPhase(2, 14, -0.3)).toBeGreaterThanOrEqual(0);
  });

  it("is invisible at birth and death and subtle in between", () => {
    expect(steamAlpha(0)).toBe(0);
    expect(steamAlpha(1)).toBe(0);
    expect(steamAlpha(0.5)).toBeCloseTo(STEAM_ALPHA);
    expect(steamAlpha(0.5, 0.2)).toBeCloseTo(0.2);
  });

  it("fills the buffers: 3 numbers and 4 colours per wisp", () => {
    const pos = new Float32Array(STEAM_N * 3);
    const col = new Float32Array(STEAM_N * 4);
    fillSteam(pos, col, STEAM_N, 1.2, base);
    const q = steamPosition(5, STEAM_N, 1.2, base);
    expect(pos[15]).toBeCloseTo(q.x);
    expect(pos[16]).toBeCloseTo(q.y);
    expect(pos[17]).toBeCloseTo(q.z);
    expect(col[5 * 4]).toBe(1);
    expect(col[5 * 4 + 3]).toBeCloseTo(steamAlpha(steamPhase(5, STEAM_N, 1.2)));
  });

  it("the trees lean by about two degrees at most, each on its own phase", () => {
    for (let i = 0; i < 6; i++) for (const t of [0, 1, 7.7, 100]) {
      const a = swayAngles(i, t);
      expect(Math.abs(a.z)).toBeLessThanOrEqual(0.035);
      expect(Math.abs(a.x)).toBeLessThanOrEqual(0.025);
    }
    expect(swayAngles(0, 1)).not.toEqual(swayAngles(1, 1));
  });
});
