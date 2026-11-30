/**
 * LANE W1-camera-input — the camera's pure maths (the mockup's `world3d.js`, no three.js here so it is tested in node): zoom limits (0.6…3, 1.75 to start), the pitch that lowers as you zoom in (`dist = 36 / zoom`, height
 * `dist × max(.46, .86 − .16 × (zoom − 1))`), the pan clamped to the map, a drag turned into a pan, a pinch into a zoom, a tap told from a drag, and the easing step. The module `modules/camera.ts` only wires these to the pointer and the camera.
 */
import { U, wz, type MapLayout } from "./world-map";

export const ZOOM_MIN = 0.6;
export const ZOOM_MAX = 3;
export const ZOOM_DEFAULT = 1.75;
/** the zoom buttons (+ / −) */
export const ZOOM_IN = 1.25;
export const ZOOM_OUT = 0.8;
/** one notch of the wheel */
export const WHEEL_IN = 1.1;
export const WHEEL_OUT = 0.9;
/** a pointer that moved more than this (px, |dx| + |dy|) was a drag, not a tap */
export const TAP_SLOP = 8;
/** the slow drift of the camera sideways (world units, radians per second) — only when the owner did not ask for less motion */
export const DRIFT_AMP = 1.2;
export const DRIFT_SPEED = 0.12;
/** how fast the camera catches up with where it was told to go (1 / s) */
export const EASE_PAN = 6;
export const EASE_ZOOM = 8;

export const clampZoom = (z: number): number => (Number.isFinite(z) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) : ZOOM_DEFAULT);

/** Where the camera looks (the ground point) and how close. */
export interface CamView {
  x: number;
  z: number;
  zoom: number;
}

/** How far the camera's own distance is from the ground point. */
export const distFor = (zoom: number): number => 36 / clampZoom(zoom);

/** The pitch: the camera's height as a share of its distance — it falls as you zoom in (.86 at zoom 1, .54 at the limit 3; the floor .46 is the formula's own). */
export const pitchFor = (zoom: number): number => Math.max(0.46, 0.86 - 0.16 * (clampZoom(zoom) - 1));

export interface PanLimits {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
/** The camera may look at the ground between the two side lanes and from the top of the office to the end of the street. */
export function panLimits(layout: Pick<MapLayout, "H">): PanLimits {
  return { minX: -14, maxX: 14, minZ: 4, maxZ: Math.max(4, layout.H * U) };
}

export function clampPan(layout: Pick<MapLayout, "H">, x: number, z: number): { x: number; z: number } {
  const l = panLimits(layout);
  return { x: Math.min(l.maxX, Math.max(l.minX, Number.isFinite(x) ? x : 0)), z: Math.min(l.maxZ, Math.max(l.minZ, Number.isFinite(z) ? z : l.minZ)) };
}

/** Home: the middle of the office, at the default zoom. */
export function homeView(layout: Pick<MapLayout, "home">): CamView {
  return { x: 0, z: wz(layout.home.y + layout.home.h / 2) + 2, zoom: ZOOM_DEFAULT };
}

/** A drag of (dx, dy) pixels from a start view: the ground follows the finger, slower the closer you are. */
export function panByDrag(layout: Pick<MapLayout, "H">, start: { x: number; z: number }, dx: number, dy: number, zoom: number): { x: number; z: number } {
  const k = 0.06 / clampZoom(zoom);
  return clampPan(layout, start.x - dx * k, start.z - dy * k);
}

/** A wheel notch: up zooms in. */
export const wheelFactor = (deltaY: number): number => (deltaY < 0 ? WHEEL_IN : WHEEL_OUT);

/** A pinch: the zoom it started at times how much the two fingers moved apart (or together). Bad distances change nothing. */
export function pinchZoom(startZoom: number, startDist: number, dist: number): number {
  if (!(startDist > 0) || !(dist > 0)) return clampZoom(startZoom);
  return clampZoom(startZoom * (dist / startDist));
}

/** Was this a tap (the pointer barely moved, and it was a single finger the whole time)? */
export const isTap = (moved: number, pinched: boolean): boolean => !pinched && moved <= TAP_SLOP;

/** One step of easing towards a target (frame-rate independent). Reduced motion: no easing, it is there at once. It lands exactly when it is near. */
export function easeStep(current: number, target: number, dt: number, rate: number, reduced = false): number {
  if (reduced || Math.abs(target - current) < 1e-4) return target;
  if (!(dt > 0)) return current;
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function easeView(cur: CamView, target: CamView, dt: number, reduced = false): CamView {
  return { x: easeStep(cur.x, target.x, dt, EASE_PAN, reduced), z: easeStep(cur.z, target.z, dt, EASE_PAN, reduced), zoom: easeStep(cur.zoom, target.zoom, dt, EASE_ZOOM, reduced) };
}

/** The sideways drift (0 when the owner asked for less motion). */
export const driftAt = (t: number, reduced: boolean): number => (reduced ? 0 : Math.sin(t * DRIFT_SPEED) * DRIFT_AMP);

/** Where the camera stands and what it looks at, for a view at time `t`. */
export function cameraPose(v: CamView, t: number, reduced: boolean): { position: [number, number, number]; target: [number, number, number] } {
  const dist = distFor(v.zoom);
  const dr = driftAt(t, reduced);
  return { position: [v.x + dr, dist * pitchFor(v.zoom), v.z + dist * 0.86], target: [v.x + dr * 0.5, 0, v.z - 1] };
}

/** The sun follows the camera so the shadows are sharp wherever it looks. */
export function sunPose(v: Pick<CamView, "x" | "z">): { position: [number, number, number]; target: [number, number, number] } {
  return { position: [v.x - 18, 40, v.z + 20], target: [v.x, 0, v.z] };
}

/** Flying to a room: its middle, kept on the map; and close enough to see it (a far-away view comes in to the default). */
export function roomView(layout: Pick<MapLayout, "H">, room: { x: number; z: number }, zoom: number): CamView {
  const p = clampPan(layout, room.x, room.z);
  return { x: p.x, z: p.z, zoom: zoom < 1.2 ? ZOOM_DEFAULT : clampZoom(zoom) };
}
