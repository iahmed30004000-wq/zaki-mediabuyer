/**
 * LANE W3-power-pulses — THE PURE PART of the electricity (no three.js, no DOM): what a room's cable, floor and pulses look like for a phase (`idle` · `working` · `outage` · `fix`, from `roomPhase`), the easing between phases, the pulses'
 * position / colour / intensity along the cable, the green ring of a fix, the sparks of an outage, and the line graph of the overhead cables between the poles. The module (`../modules/power.ts`) only applies these numbers to meshes and materials.
 * Ported 1:1 from the mockup's `w3Fx` / `w3RoomFx` / `w3Poles` / `sparkStep`; every number here comes from there. Nothing is random: a flicker is a function of the time, so the same (phase, t) always looks the same.
 */
import type { RoomPhase } from "@/core/world-state";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// ───────────────────────── colours
/** The glow of a desk's tone (1…6): the kit's `--cat-1…6` of the dark theme, bright enough to light a floor. The room's own colour is the fallback before anybody works there. */
export const TONE_GLOW = ["#B592F5", "#E07AD0", "#F38BAF", "#6FD0DD", "#B5DA6A", "#7DA2F2"] as const;
export const toneGlow = (tone: number | null | undefined): string | null => (tone && tone >= 1 && tone <= 6 ? TONE_GLOW[Math.floor(tone) - 1]! : null);
export const OUT_RED = "#FF2A2A";
export const FIX_GREEN = "#2BD68A";
export const PULSE_IDLE = "#FFE27A";

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n);
const frac = (n: number): number => n - Math.floor(n);

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? [...h].map((c) => c + c).join("") : h.padEnd(6, "0");
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
export function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number): string => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}
/** `a` towards `b` by `t` (0…1), in sRGB, as a hex. */
export function lerpHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const k = clamp01(t);
  return rgbToHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
}

// ───────────────────────── easing
/** Frame-rate independent approach of `cur` to `target` (a rate of 5 = about 0.2 s to settle). `reduced` (or an infinite rate) snaps: no animation of the change. */
export function approach(cur: number, target: number, dt: number, rate: number): number {
  if (!Number.isFinite(rate)) return target;
  if (dt <= 0) return cur;
  const k = 1 - Math.exp(-rate * dt);
  const v = cur + (target - cur) * k;
  return Math.abs(v - target) < 1e-3 ? target : v;
}
export function approachHex(cur: string, target: string, dt: number, rate: number): string {
  if (cur === target) return cur;
  if (!Number.isFinite(rate)) return target;
  const A = hexToRgb(cur);
  const B = hexToRgb(target);
  const k = dt <= 0 ? 0 : 1 - Math.exp(-rate * dt);
  const next = rgbToHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k);
  return Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]) < 3 ? target : next;
}

/** How fast the look of a room follows its phase. */
export const MIX_RATE = 5;
export const TONE_RATE = 6;

/** How much of each phase a room shows now (each eased on its own, so a change of phase is a cross-fade). `idle` is whatever is left. */
export interface Mix {
  work: number;
  out: number;
  fix: number;
}
export const CALM: Mix = { work: 0, out: 0, fix: 0 };
export const mixTarget = (phase: RoomPhase): Mix => ({ work: phase === "working" ? 1 : 0, out: phase === "outage" ? 1 : 0, fix: phase === "fix" ? 1 : 0 });
export function easeMix(cur: Mix, phase: RoomPhase, dt: number, reduced: boolean): Mix {
  const g = mixTarget(phase);
  const r = reduced ? Infinity : MIX_RATE;
  return { work: approach(cur.work, g.work, dt, r), out: approach(cur.out, g.out, dt, r), fix: approach(cur.fix, g.fix, dt, r) };
}

// ───────────────────────── flicker
/** The outage's stutter: 1 = lit, 0 = dark, about two thirds lit; a function of `t` only (the mockup used a coin per frame). Reduced motion: always lit. */
export function flicker(t: number, reduced: boolean): number {
  if (reduced) return 1;
  return Math.sin(t * 31) + Math.sin(t * 17.3 + 1) > -0.45 ? 1 : 0;
}

// ───────────────────────── the look of a room
export interface PowerLook {
  /** the colour of the floor's glow and of the cable's emissive (the working desk's tone · red in an outage · green in a fix) */
  tint: string;
  /** the floor's emissive intensity */
  floorI: number;
  /** the cable's emissive intensity */
  cableI: number;
  /** pulses */
  pulseSpeed: number;
  pulseColor: string;
  /** 0 = hidden (the line is dead in an outage) … 1 */
  pulseOpacity: number;
  /** sparks at the break */
  sparks: boolean;
  /** how much of the green ring is shown (0…1) */
  ring: number;
  /** how much of the outage is shown (0…1) */
  out: number;
  working: number;
}

/** The pulses' speed in laps per second (the mockup: 0.9 while somebody works, 0.3 in the calm). A fix shows the line coming back: fast and green. An outage: none. */
export const PULSE_SPEED = { idle: 0.3, working: 0.9, fix: 0.9, outage: 0 } as const;
export const pulseSpeed = (phase: RoomPhase): number => PULSE_SPEED[phase === "working" ? "working" : phase === "fix" ? "fix" : phase === "outage" ? "outage" : "idle"];

/** The colour of the pulses of a phase: the desk's tone while it works, green in a fix, red (hidden) in an outage, the calm yellow otherwise. */
export function pulseColor(phase: RoomPhase, tone: string): string {
  return phase === "working" ? tone : phase === "fix" ? FIX_GREEN : phase === "outage" ? OUT_RED : PULSE_IDLE;
}
/** The intensity of a pulse along its way: a soft envelope, dim at both ends of the cable. */
export const pulseGlow = (u: number): number => 0.4 + 0.6 * Math.sin(Math.PI * clamp01(u));
/** The position (0…1 along the cable) of pulse `i` of `n` given the lap counter `base` (which grows by `speed × dt`). */
export const pulseU = (base: number, i: number, n: number): number => frac(base + i / n);
export const advancePulse = (base: number, dt: number, speed: number): number => frac(base + dt * speed);
/** The pulse's opacity: the envelope times how much of the line is alive. */
export const pulseOpacity = (alive: number, u: number): number => clamp01(alive) * pulseGlow(u);

/** The colour the floor and the cable take: the weighted mean of the phases' colours (so a cross-fade from the tone to red passes through the colours between). */
export function tintOf(mix: Mix, tone: string): { color: string; w: number } {
  const w = mix.work + mix.out + mix.fix;
  if (w < 1e-3) return { color: "#000000", w: 0 };
  const T = hexToRgb(tone);
  const R = hexToRgb(OUT_RED);
  const G = hexToRgb(FIX_GREEN);
  const c = (i: 0 | 1 | 2): number => (T[i] * mix.work + R[i] * mix.out + G[i] * mix.fix) / w;
  return { color: rgbToHex(c(0), c(1), c(2)), w };
}

/**
 * Everything a room shows at time `t`, from its eased `mix` and the tone colour of the desk working there. Idle is the calm: no floor glow, a faint cable, slow yellow pulses. Reduced motion: no flicker, no breathing, still the same colours.
 */
export function lookOf(mix: Mix, tone: string, t: number, reduced: boolean): PowerLook {
  const fl = flicker(t, reduced);
  const wave = (f: number): number => (reduced ? 0 : Math.sin(t * f));
  const { work, out, fix } = mix;
  const idle = clamp01(1 - work - out - fix);
  const tint = tintOf(mix, tone);
  const floorI = work * (0.12 + 0.05 * wave(3)) + out * (reduced ? 0.4 : 0.3 + 0.22 * Math.sin(t * 12)) + fix * 0.1;
  const cableI = work * 0.35 + out * (fl ? 0.9 : 0.1) + fix * 0.6;
  const speed = work * PULSE_SPEED.working + fix * PULSE_SPEED.fix + idle * PULSE_SPEED.idle;
  // the pulse's colour: tone / green / calm yellow by weight
  const pw = work + fix + idle;
  const T = hexToRgb(tone);
  const G = hexToRgb(FIX_GREEN);
  const Y = hexToRgb(PULSE_IDLE);
  const pc = (i: 0 | 1 | 2): number => (pw > 0 ? (T[i] * work + G[i] * fix + Y[i] * idle) / pw : Y[i]);
  return {
    tint: tint.color,
    floorI,
    cableI,
    pulseSpeed: speed,
    pulseColor: rgbToHex(pc(0), pc(1), pc(2)),
    pulseOpacity: clamp01(1 - out),
    sparks: !reduced && out > 0.5,
    ring: fix,
    out,
    working: work,
  };
}

// ───────────────────────── the green ring of a fix
export const RING_PERIOD_S = 2.4;
export const RING_GROW_S = 1.3;
/**
 * The ring on the floor while the fix is shown: it opens from the room's centre over 1.3 s and fades, again every 2.4 s while the fix window (`WORLD_FIX_SHOW_S`) lasts. `age` = seconds since this room's fix was first seen. `grow` is the scale (the room's `size` is
 * the longer side), `opacity` 0…0.9. Reduced motion: a still ring at the room's size, half lit.
 */
export function ringAt(age: number, size: number, reduced: boolean): { scale: number; opacity: number } {
  if (reduced) return { scale: 1 + size * 0.3, opacity: 0.5 };
  const a = age < 0 ? 0 : age % RING_PERIOD_S;
  if (a >= RING_GROW_S) return { scale: 1 + size * 0.55, opacity: 0 };
  return { scale: 1 + (a / RING_GROW_S) * size * 0.55, opacity: (1 - a / RING_GROW_S) * 0.9 };
}

// ───────────────────────── sparks at the break
export interface SparkPool {
  pos: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  n: number;
}
export function newSparkPool(n = 40): SparkPool {
  return { pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), n };
}
/** One step of the sparks (the mockup's `sparkStep`): a dead spark is born at `origin` with a random push, then gravity. `rand` is injected (`Math.random` in the world, a fixed sequence in tests). */
export function stepSparks(s: SparkPool, origin: Vec3, dt: number, rand: () => number): void {
  for (let i = 0; i < s.n; i++) {
    s.life[i]! -= dt;
    if (s.life[i]! <= 0) {
      s.life[i] = 0.25 + rand() * 0.6;
      s.pos[i * 3] = origin.x;
      s.pos[i * 3 + 1] = origin.y;
      s.pos[i * 3 + 2] = origin.z;
      s.vel[i * 3] = (rand() - 0.5) * 3;
      s.vel[i * 3 + 1] = rand() * 2.6;
      s.vel[i * 3 + 2] = 0.4 + rand() * 1.6;
    }
    s.vel[i * 3 + 1]! -= 9 * dt;
    s.pos[i * 3]! += s.vel[i * 3]! * dt;
    s.pos[i * 3 + 1]! += s.vel[i * 3 + 1]! * dt;
    s.pos[i * 3 + 2]! += s.vel[i * 3 + 2]! * dt;
  }
}

// ───────────────────────── the cable and the overhead lines
/**
 * The four points of the cable from the pole to the power panel (the mockup's CatmullRom): off the pole's insulator, down the wall, in front of the back wall (`wallZ` = the room's back wall z + 0.08), into the panel's top. `pole` is the top of the pole, `panel` the
 * point on the panel's face the props lane gives (the mockup: 0.08 in front of the panel's centre).
 */
export function cablePoints(pole: Vec3, panel: Vec3, backWallZ: number): [Vec3, Vec3, Vec3, Vec3] {
  return [
    { x: pole.x - 0.35, y: pole.y + 0.03, z: pole.z },
    { x: pole.x - 0.3, y: 2.75, z: pole.z + 0.2 },
    { x: panel.x, y: 2.2, z: backWallZ + 0.08 },
    { x: panel.x, y: 1.9, z: panel.z - 0.04 },
  ];
}

export interface Span {
  a: Vec3;
  b: Vec3;
  /** the sag's control point */
  mid: Vec3;
}
/** The two insulators on a pole's cross-arm, as offsets in x. */
export const POLE_ARMS = [-0.35, 0.35] as const;
export const SAG = 0.45;
export const SAME_ROW = 0.5;
/** The poles in rows (the mockup sorts by z then x and joins neighbours within half a unit of z): the poles of a row, left to right, rows by z. */
export function poleRows(poles: readonly Vec3[]): Vec3[][] {
  const sorted = [...poles].sort((p, q) => p.z - q.z || p.x - q.x);
  const rows: Vec3[][] = [];
  for (const p of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0]!.z - p.z) <= SAME_ROW) row.push(p);
    else rows.push([p]);
  }
  return rows.map((r) => r.sort((p, q) => p.x - q.x));
}
/** The overhead lines: from each pole to the next one of its row, two cables (one per insulator), each sagging 0.45 in the middle, at the height of the insulators (the pole's top + 0.03). */
export function overheadSpans(poles: readonly Vec3[]): Span[] {
  const spans: Span[] = [];
  for (const row of poleRows(poles)) {
    for (let i = 1; i < row.length; i++) {
      const p = row[i - 1]!;
      const q = row[i]!;
      for (const o of POLE_ARMS) {
        const a = { x: p.x + o, y: p.y + 0.03, z: p.z };
        const b = { x: q.x + o, y: q.y + 0.03, z: q.z };
        spans.push({ a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - SAG, z: (a.z + b.z) / 2 } });
      }
    }
  }
  return spans;
}
/** A signature of the poles (to rebuild the lines only when a pole appears or moves). */
export const polesSig = (poles: readonly Vec3[]): string => poles.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`).sort().join("|");
