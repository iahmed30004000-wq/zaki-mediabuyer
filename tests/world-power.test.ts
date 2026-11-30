/**
 * WORLD · W3-power-pulses — the pure numbers of the electricity: the pulses' position / colour / intensity by phase and time, the easing between phases, the outage flicker, the fix ring, the sparks, the cable's points and the overhead-line graph between poles.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { powerModule } from "@/components/ui/world/modules/power";
import type { RoomHandle, WorldContext } from "@/components/ui/world/types";
import { roomPhase, type RoomPhase } from "@/core/world-state";
import { noEvents, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import {
  CALM,
  FIX_GREEN,
  OUT_RED,
  PULSE_IDLE,
  PULSE_SPEED,
  TONE_GLOW,
  advancePulse,
  approach,
  approachHex,
  cablePoints,
  easeMix,
  flicker,
  hexToRgb,
  lerpHex,
  lookOf,
  mixTarget,
  newSparkPool,
  overheadSpans,
  poleRows,
  polesSig,
  pulseColor,
  pulseGlow,
  pulseOpacity,
  pulseSpeed,
  pulseU,
  ringAt,
  stepSparks,
  tintOf,
  toneGlow,
  type Mix,
} from "@/components/ui/world/power/model";

const PHASES: RoomPhase[] = ["idle", "working", "outage", "fix"];
const settle = (phase: RoomPhase, from: Mix = CALM): Mix => {
  let m = from;
  for (let i = 0; i < 200; i++) m = easeMix(m, phase, 0.05, false);
  return m;
};

describe("pulses", () => {
  it("run fast while somebody works, slow in the calm, and not at all in an outage", () => {
    expect(pulseSpeed("working")).toBe(0.9);
    expect(pulseSpeed("idle")).toBe(0.3);
    expect(pulseSpeed("outage")).toBe(0);
    expect(pulseSpeed("fix")).toBeGreaterThan(pulseSpeed("idle"));
    expect(PULSE_SPEED.working).toBeGreaterThan(PULSE_SPEED.idle);
  });
  it("are spread evenly and wrap round the cable", () => {
    expect([0, 1, 2].map((i) => pulseU(0, i, 3))).toEqual([0, 1 / 3, 2 / 3]);
    expect(pulseU(0.9, 1, 3)).toBeCloseTo(0.9 + 1 / 3 - 1, 9);
    for (const b of [0, 0.3, 0.77, 5.2]) for (let i = 0; i < 3; i++) expect(pulseU(b, i, 3)).toBeGreaterThanOrEqual(0);
  });
  it("move by speed × time, and a lap is a lap", () => {
    expect(advancePulse(0, 1, 0.9)).toBeCloseTo(0.9, 9);
    expect(advancePulse(0.9, 1, 0.9)).toBeCloseTo(0.8, 9);
    expect(advancePulse(0.4, 10, 0)).toBe(0.4);
    // an outage does not move them
    expect(advancePulse(0.4, 3, pulseSpeed("outage"))).toBe(0.4);
  });
  it("take the desk's tone while it works, green in a fix, the calm yellow otherwise", () => {
    expect(pulseColor("working", "#6FD0DD")).toBe("#6FD0DD");
    expect(pulseColor("fix", "#6FD0DD")).toBe(FIX_GREEN);
    expect(pulseColor("idle", "#6FD0DD")).toBe(PULSE_IDLE);
    expect(pulseColor("outage", "#6FD0DD")).toBe(OUT_RED);
  });
  it("glow softly in the middle of the cable and fade at its ends; none in an outage", () => {
    expect(pulseGlow(0.5)).toBeCloseTo(1, 9);
    expect(pulseGlow(0)).toBeCloseTo(0.4, 9);
    expect(pulseGlow(1)).toBeCloseTo(0.4, 9);
    expect(pulseGlow(0.25)).toBeLessThan(pulseGlow(0.5));
    expect(pulseOpacity(0, 0.5)).toBe(0);
    expect(pulseOpacity(1, 0.5)).toBeCloseTo(1, 9);
    expect(pulseOpacity(2, 0.5)).toBeLessThanOrEqual(1);
  });
});

describe("the look of a phase", () => {
  const tone = "#6FD0DD";
  it("idle is calm: no floor glow, no cable glow, slow yellow pulses", () => {
    const l = lookOf(settle("idle"), tone, 1.7, false);
    expect(l.floorI).toBe(0);
    expect(l.cableI).toBe(0);
    expect(l.pulseSpeed).toBeCloseTo(0.3, 9);
    expect(l.pulseColor).toBe(PULSE_IDLE);
    expect(l.pulseOpacity).toBe(1);
    expect(l.sparks).toBe(false);
    expect(l.ring).toBe(0);
  });
  it("working: the floor and the cable take the desk's colour, pulses fast", () => {
    const l = lookOf(settle("working"), tone, 1.7, false);
    expect(l.tint).toBe(tone);
    expect(l.pulseColor).toBe(tone);
    expect(l.floorI).toBeGreaterThan(0.06);
    expect(l.floorI).toBeLessThan(0.2);
    expect(l.cableI).toBeCloseTo(0.35, 9);
    expect(l.pulseSpeed).toBeCloseTo(0.9, 9);
  });
  it("outage: red floor and cable, no pulses, sparks, ", () => {
    const l = lookOf(settle("outage"), tone, 1.7, false);
    expect(l.tint).toBe(OUT_RED);
    expect(l.pulseSpeed).toBe(0);
    expect(l.pulseOpacity).toBe(0);
    expect(l.sparks).toBe(true);
    expect(l.floorI).toBeGreaterThan(0.07);
    expect(l.out).toBe(1);
  });
  it("fix: a green cable and the green ring, pulses green, no sparks", () => {
    const l = lookOf(settle("fix"), tone, 1.7, false);
    expect(l.tint).toBe(FIX_GREEN);
    expect(l.cableI).toBeCloseTo(0.6, 9);
    expect(l.pulseColor).toBe(FIX_GREEN);
    expect(l.ring).toBe(1);
    expect(l.sparks).toBe(false);
  });
  it("reduced motion: no sparks, no flicker, no breathing; the colours are the same", () => {
    const a = lookOf(settle("outage"), tone, 0.31, true);
    const b = lookOf(settle("outage"), tone, 9.77, true);
    expect(a).toEqual(b);
    expect(a.sparks).toBe(false);
    expect(a.tint).toBe(OUT_RED);
    const w1 = lookOf(settle("working"), tone, 0.1, true);
    const w2 = lookOf(settle("working"), tone, 5.9, true);
    expect(w1).toEqual(w2);
    expect(w1.tint).toBe(tone);
  });
  it("moves with the time only through the flicker and the breathing (the same t gives the same look)", () => {
    const m = settle("outage");
    expect(lookOf(m, tone, 3.3, false)).toEqual(lookOf(m, tone, 3.3, false));
    const cables = new Set<number>();
    for (let i = 0; i < 100; i++) cables.add(lookOf(m, tone, i * 0.037, false).cableI);
    expect([...cables].sort()).toEqual([0.1, 0.9]);
  });
});

describe("easing between phases", () => {
  it("targets: one phase at a time, idle is nothing", () => {
    expect(mixTarget("idle")).toEqual(CALM);
    expect(mixTarget("working")).toEqual({ work: 1, out: 0, fix: 0 });
    expect(mixTarget("outage")).toEqual({ work: 0, out: 1, fix: 0 });
    expect(mixTarget("fix")).toEqual({ work: 0, out: 0, fix: 1 });
  });
  it("is gradual: the first frame of an outage is not yet red", () => {
    const m = easeMix(settle("working"), "outage", 1 / 60, false);
    expect(m.out).toBeGreaterThan(0);
    expect(m.out).toBeLessThan(0.2);
    expect(m.work).toBeLessThan(1);
    expect(m.work).toBeGreaterThan(0.8);
  });
  it("settles on the target and never overshoots", () => {
    for (const p of PHASES) {
      let m = settle("working");
      for (let i = 0; i < 400; i++) {
        m = easeMix(m, p, 1 / 30, false);
        for (const v of [m.work, m.out, m.fix]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
      expect(m).toEqual(mixTarget(p));
    }
  });
  it("snaps with reduced motion", () => {
    expect(easeMix(CALM, "outage", 1 / 60, true)).toEqual({ work: 0, out: 1, fix: 0 });
  });
  it("cross-fades the colour from the tone to red (a weighted mean) and shows nothing when nothing is on", () => {
    expect(tintOf(CALM, "#6FD0DD")).toEqual({ color: "#000000", w: 0 });
    const half = tintOf({ work: 0.5, out: 0.5, fix: 0 }, "#000000");
    expect(half.w).toBe(1);
    expect(hexToRgb(half.color)[0]).toBeCloseTo(hexToRgb(OUT_RED)[0] / 2, -1);
    const mid = tintOf({ work: 0.3, out: 0.3, fix: 0 }, "#6FD0DD");
    expect(mid.w).toBeCloseTo(0.6, 9);
    expect(mid.color).toBe(lerpHex("#6FD0DD", OUT_RED, 0.5));
  });
  it("approach / approachHex are frame-rate independent enough and snap near the target", () => {
    const one = approach(0, 1, 0.1, 5);
    const two = approach(approach(0, 1, 0.05, 5), 1, 0.05, 5);
    expect(one).toBeCloseTo(two, 6);
    expect(approach(0.9995, 1, 0.016, 5)).toBe(1);
    expect(approach(0.3, 1, 0, 5)).toBe(0.3);
    expect(approach(0.3, 1, 0.1, Infinity)).toBe(1);
    expect(approachHex("#000000", "#FFFFFF", 0.1, Infinity)).toBe("#FFFFFF");
    const h = approachHex("#000000", "#FFFFFF", 0.1, 6);
    expect(hexToRgb(h)[0]).toBeGreaterThan(0);
    expect(hexToRgb(h)[0]).toBeLessThan(255);
  });
});

describe("the outage's flicker", () => {
  it("flicker is two thirds lit or so, deterministic, and steady in reduced motion", () => {
    let lit = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) lit += flicker(i * 0.0137, false);
    expect(lit / N).toBeGreaterThan(0.5);
    expect(lit / N).toBeLessThan(0.85);
    expect(flicker(4.2, false)).toBe(flicker(4.2, false));
    for (let i = 0; i < 50; i++) expect(flicker(i * 0.3, true)).toBe(1);
  });
});

describe("the green ring of a fix", () => {
  it("opens from small to the room's size while fading, then rests until the next one", () => {
    const a = ringAt(0, 7, false);
    const b = ringAt(0.65, 7, false);
    const c = ringAt(1.3, 7, false);
    expect(a.scale).toBeCloseTo(1, 9);
    expect(a.opacity).toBeCloseTo(0.9, 9);
    expect(b.scale).toBeGreaterThan(a.scale);
    expect(b.opacity).toBeLessThan(a.opacity);
    expect(c.opacity).toBe(0);
    expect(ringAt(2.4, 7, false)).toEqual(a);
    expect(ringAt(-3, 7, false)).toEqual(a);
  });
  it("is a still half-lit ring when the owner asked for calm", () => {
    expect(ringAt(0, 7, true)).toEqual(ringAt(5, 7, true));
    expect(ringAt(0, 7, true).opacity).toBeGreaterThan(0);
  });
});

describe("sparks", () => {
  const seq = (): (() => number) => {
    let i = 0;
    return () => ((i++ * 0.37) % 1);
  };
  it("are born at the panel and fall with gravity", () => {
    const s = newSparkPool(10);
    const o = { x: 4, y: 1.6, z: -2 };
    stepSparks(s, o, 0, seq());
    for (let i = 0; i < 10; i++) {
      expect(s.pos[i * 3]).toBe(4);
      expect(s.pos[i * 3 + 1]).toBeCloseTo(1.6, 5);
      expect(s.pos[i * 3 + 2]).toBe(-2);
      expect(s.life[i]).toBeGreaterThanOrEqual(0.25);
      expect(s.vel[i * 3 + 2]).toBeGreaterThanOrEqual(0.4);
    }
    const vy = s.vel[1]!;
    stepSparks(s, o, 0.1, seq());
    expect(s.vel[1]!).toBeCloseTo(vy - 0.9, 6);
  });
  it("are born again when they die", () => {
    const s = newSparkPool(4);
    const o = { x: 0, y: 1, z: 0 };
    stepSparks(s, o, 0, seq());
    const first = s.life[0]!;
    stepSparks(s, o, first + 0.01, seq());
    expect(s.life[0]!).toBeGreaterThan(0.2);
  });
});

describe("the cable from the pole to the panel", () => {
  it("leaves the pole's insulator, goes down in front of the back wall and ends on the panel (the mockup's four points)", () => {
    const pole = { x: 10.75, y: 3.42, z: -8.95 };
    const panel = { x: 10.45, y: 1.6, z: -8.2 };
    const p = cablePoints(pole, panel, -8.5 - 0.0);
    expect(p[0].x).toBeCloseTo(10.4, 9);
    expect(p[0].y).toBeCloseTo(3.45, 9);
    expect(p[0].z).toBe(-8.95);
    expect(p[1].y).toBe(2.75);
    expect(p[2]).toMatchObject({ x: 10.45, y: 2.2 });
    expect(p[2].z).toBeCloseTo(-8.42, 9);
    expect(p[3]).toMatchObject({ x: 10.45, y: 1.9 });
    expect(p[3].z).toBeCloseTo(-8.24, 9);
    // from the top of the pole down to the panel: always descending
    expect(p.map((q) => q.y)).toEqual([...p.map((q) => q.y)].sort((a, b) => b - a));
  });
});

describe("the tone glow", () => {
  it("one colour for each of the six tones, none for a tone that is not one", () => {
    expect(TONE_GLOW).toHaveLength(6);
    expect(new Set(TONE_GLOW).size).toBe(6);
    expect(toneGlow(1)).toBe(TONE_GLOW[0]);
    expect(toneGlow(6)).toBe(TONE_GLOW[5]);
    expect(toneGlow(0)).toBeNull();
    expect(toneGlow(7)).toBeNull();
    expect(toneGlow(null)).toBeNull();
  });
});

describe("the overhead lines between the poles", () => {
  const pole = (x: number, z: number) => ({ x, y: 3.42, z });
  it("joins neighbours of a row, left to right, whatever the order they come in", () => {
    const poles = [pole(20, -9), pole(0, -9), pole(10, -9)];
    const rows = poleRows(poles);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.map((p) => p.x)).toEqual([0, 10, 20]);
    const spans = overheadSpans(poles);
    expect(spans).toHaveLength(4);
    expect(spans.map((s) => [s.a.x, s.b.x])).toEqual([[-0.35, 9.65], [0.35, 10.35], [9.65, 19.65], [10.35, 20.35]]);
  });
  it("never joins one row to another, and a lone pole has no line", () => {
    const poles = [pole(0, -9), pole(10, -9), pole(0, 4), pole(10, 4.3), pole(30, 20)];
    expect(poleRows(poles).map((r) => r.length)).toEqual([2, 2, 1]);
    const spans = overheadSpans(poles);
    expect(spans).toHaveLength(4);
    for (const s of spans) expect(Math.abs(s.a.z - s.b.z)).toBeLessThanOrEqual(0.5);
    expect(overheadSpans([pole(0, 0)])).toEqual([]);
    expect(overheadSpans([])).toEqual([]);
  });
  it("two cables per gap, each sagging 0.45 under the insulators in the middle", () => {
    const [s] = overheadSpans([pole(0, 0), pole(10, 0)]);
    expect(s!.a.x).toBe(-0.35);
    expect(s!.a.y).toBeCloseTo(3.45, 9);
    expect(s!.a.z).toBe(0);
    expect(s!.mid.y).toBeCloseTo(3, 9);
    expect(s!.mid.x).toBeCloseTo(4.65, 9);
  });
  it("the signature changes only when a pole appears or moves", () => {
    const a = [pole(0, 0), pole(10, 0)];
    expect(polesSig(a)).toBe(polesSig([...a].reverse()));
    expect(polesSig(a)).not.toBe(polesSig([pole(0, 0), pole(10.5, 0)]));
    expect(polesSig([])).toBe("");
  });
});

describe("phase of a room from the snapshot drives the look", () => {
  const desk = (o: Partial<WorldDeskView> & { key: string }): WorldDeskView => ({ name: o.key, kind: "agent", tone: 4, preset: null, avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...o });
  const world = (desks: WorldDeskView[], events = noEvents()): WorldSnapshot => ({ at: "2026-11-30T10:00:00.000Z", systems: [], desks, events });
  it("working → outage → fix → calm, each with its own look", () => {
    const w = world([desk({ key: "a", at: "orders" })]);
    const working = roomPhase(w, "orders");
    expect(working.phase).toBe("working");
    expect(lookOf(settle(working.phase), toneGlow(4)!, 0, false).tint).toBe(toneGlow(4));
    const out = world([desk({ key: "a", at: "orders", blocked: true })], { ...noEvents(), outages: [{ id: "o1", system: "orders", since: w.at, desk: "a", note: null }] });
    expect(roomPhase(out, "orders").phase).toBe("outage");
    const fix = world([], { ...noEvents(), fixes: [{ id: "f1", system: "orders", at: "2026-11-30T09:59:58.000Z", by: "claude" }] });
    expect(roomPhase(fix, "orders").phase).toBe("fix");
    const later = new Date("2026-11-30T10:00:20.000Z");
    expect(roomPhase(fix, "orders", later).phase).toBe("idle");
  });
});

describe("the module on a fake world (no WebGL needed)", () => {
  const room = (key: string, x: number): RoomHandle => ({
    key,
    color: "#F2994A",
    x,
    z: 0,
    w: 8,
    d: 6,
    group: new THREE.Group(),
    floorMat: new THREE.MeshStandardMaterial(),
    brandMat: new THREE.MeshStandardMaterial(),
    sign: new THREE.Mesh(),
    screens: [],
    props: { leds: Array.from({ length: 12 }, () => new THREE.MeshStandardMaterial()), bulb: new THREE.MeshStandardMaterial(), panelLed: new THREE.MeshStandardMaterial(), panel: null, pole: null },
  });
  const snap = (over: Partial<WorldSnapshot> = {}): WorldSnapshot => ({ at: "2026-11-30T10:00:00.000Z", systems: [], desks: [], events: noEvents(), ...over });
  const ctxOf = (state: WorldSnapshot, reduced = false, keys = ["orders", "landing"]): WorldContext => {
    const rooms: Record<string, RoomHandle> = {};
    keys.forEach((k, i) => (rooms[k] = room(k, i * 12)));
    return { opts: { reducedMotion: reduced }, scene: new THREE.Scene(), rooms, state } as unknown as WorldContext;
  };
  const run = (ctx: WorldContext, secs: number, t0 = 0): number => {
    let t = t0;
    for (let i = 0; i < secs * 30; i++) {
      t += 1 / 30;
      powerModule.update!(ctx, 1 / 30, t);
    }
    return t;
  };
  const outage = { ...noEvents(), outages: [{ id: "o", system: "orders", since: "2026-11-30T10:00:00.000Z", desk: null, note: null }] };

  it("draws no cable until the props lane gives the pole and the panel, then builds it (and the overhead line) by itself", () => {
    const ctx = ctxOf(snap());
    powerModule.init!(ctx);
    run(ctx, 0.5);
    expect(ctx.rooms.orders!.group.children).toHaveLength(1); // only the ring
    expect(ctx.scene.children.filter((c) => c instanceof THREE.Mesh)).toHaveLength(0);
    for (const r of Object.values(ctx.rooms)) {
      r.props.pole = new THREE.Vector3(r.x + 3, 3.42, -3.45);
      r.props.panel = new THREE.Vector3(r.x + 3, 1.6, -2.65);
    }
    run(ctx, 0.5, 1);
    expect(ctx.rooms.orders!.group.children).toHaveLength(1 + 1 + 3); // ring, tube, three pulses
    expect(ctx.scene.children.filter((c) => c instanceof THREE.Mesh)).toHaveLength(2); // two cables between the two poles
    powerModule.dispose!(ctx);
    expect(ctx.scene.children).toHaveLength(0);
    expect(ctx.rooms.orders!.group.children).toHaveLength(0);
  });
  it("an outage turns the floor red, hides the pulses and throws sparks; the end of it goes calm again", () => {
    const ctx = ctxOf(snap({ events: outage }));
    powerModule.init!(ctx);
    const r = ctx.rooms.orders!;
    r.props.pole = new THREE.Vector3(3, 3.42, -3.45);
    r.props.panel = new THREE.Vector3(3, 1.6, -2.65);
    const t = run(ctx, 2);
    expect(r.floorMat.emissive.getHexString()).toBe(new THREE.Color(OUT_RED).getHexString());
    expect(r.floorMat.emissiveIntensity).toBeGreaterThan(0.05);
    expect(r.group.children.filter((c) => c instanceof THREE.Mesh && !c.visible && c.geometry instanceof THREE.SphereGeometry)).toHaveLength(3);
    expect(ctx.scene.children.some((c) => c instanceof THREE.Points && c.visible)).toBe(true);
    expect(ctx.rooms.landing!.floorMat.emissiveIntensity).toBe(0);
    ctx.state = snap();
    run(ctx, 3, t);
    expect(r.floorMat.emissiveIntensity).toBe(0);
    expect(r.group.children.filter((c) => c instanceof THREE.Mesh && c.visible && c.geometry instanceof THREE.SphereGeometry)).toHaveLength(3);
    expect(ctx.scene.children.some((c) => c instanceof THREE.Points && c.visible)).toBe(false);
    powerModule.dispose!(ctx);
  });
  it("never touches the props lane's LEDs, lamp, panel LED or the brand panel", () => {
    const ctx = ctxOf(snap({ events: outage }));
    powerModule.init!(ctx);
    const r = ctx.rooms.orders!;
    const before = [...r.props.leds, r.props.bulb!, r.props.panelLed!, r.brandMat].map((m) => `${m.emissive.getHex()}:${m.emissiveIntensity}`);
    run(ctx, 2);
    expect([...r.props.leds, r.props.bulb!, r.props.panelLed!, r.brandMat].map((m) => `${m.emissive.getHex()}:${m.emissiveIntensity}`)).toEqual(before);
    powerModule.dispose!(ctx);
  });
  it("a fix shows the green ring, then it is gone; reduced motion has no sparks", () => {
    const fix = { ...noEvents(), fixes: [{ id: "f", system: "orders", at: "2026-11-30T09:59:58.000Z", by: "claude" }] };
    const ctx = ctxOf(snap({ events: fix }));
    powerModule.init!(ctx);
    const ring = ctx.rooms.orders!.group.children[0] as THREE.Mesh;
    run(ctx, 0.2);
    expect(ring.visible).toBe(true);
    ctx.state = snap();
    run(ctx, 3, 0.2);
    expect(ring.visible).toBe(false);
    const calm = ctxOf(snap({ events: outage }), true);
    powerModule.init!(calm);
    run(calm, 1);
    expect(calm.scene.children.some((c) => c instanceof THREE.Points && c.visible)).toBe(false);
    expect(calm.rooms.orders!.floorMat.emissive.getHexString()).toBe(new THREE.Color(OUT_RED).getHexString());
  });
});
