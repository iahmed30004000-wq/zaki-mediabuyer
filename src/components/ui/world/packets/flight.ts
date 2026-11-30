/**
 * W3-packets-steam — THE FLIGHT of a data packet (pure): the way from a room to the office (out of the room's door, along the lane, in at the office door — the walkers' own points from `core/world-map.ts`), the arc over it, how it fades, and the small
 * pulse of light when it lands. Motion is only translate + opacity + light: the packet never changes size.
 */
import { pathTo, wx, wz, type MapLayout } from "@/core/world-map";

export interface Pt2 {
  x: number;
  z: number;
}
export interface Pt3 extends Pt2 {
  y: number;
}

/** how high above the floor the packet leaves a room and arrives at the office */
export const PACKET_Y0 = 1.4;
export const PACKET_Y1 = 1.6;
/** the light at the office: how long it lasts (s), how fast it rises (s) and how bright at most */
export const PULSE_LEN_S = 1;
export const PULSE_RISE_S = 0.12;
export const PULSE_PEAK = 14;

/** the way in world units: the room's middle, the door points of `pathTo` (room → office), the office's middle; repeated points removed */
export function flightPath(L: MapLayout, system: string, from: Pt2, to: Pt2): Pt2[] {
  const pts: Pt2[] = [{ x: from.x, z: from.z }];
  if (L.rooms[system]) for (const p of pathTo(L, system, "home")) pts.push({ x: wx(p.x), z: wz(p.y) });
  pts.push({ x: to.x, z: to.z });
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1]!.x, p.z - pts[i - 1]!.z) > 1e-6);
}

export function pathLength(pts: readonly Pt2[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
  return n;
}

/** seconds for the whole flight: longer for a farther room */
export const flightDuration = (len: number): number => Math.min(3.4, Math.max(1.4, 1.2 + len * 0.035));
/** how high the arc rises over the way (world units) */
export const arcHeight = (len: number): number => 3 + Math.min(4, len * 0.05);

/** Where the packet is at progress `e` (0..1, clamped): along the way at an even speed, rising in a sine arc over the straight height from `y0` to `y1`. */
export function flightPosition(pts: readonly Pt2[], e: number, arcH: number, y0: number = PACKET_Y0, y1: number = PACKET_Y1): Pt3 {
  const k = Math.min(1, Math.max(0, e));
  const total = pathLength(pts);
  const base = y0 + (y1 - y0) * k;
  const y = base + Math.sin(k * Math.PI) * arcH;
  if (pts.length === 0) return { x: 0, y, z: 0 };
  if (pts.length === 1 || total === 0) return { x: pts[0]!.x, y, z: pts[0]!.z };
  if (k >= 1) return { x: pts[pts.length - 1]!.x, y, z: pts[pts.length - 1]!.z };
  let d = k * total;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= seg || i === pts.length - 1) {
      const f = seg === 0 ? 1 : Math.min(1, d / seg);
      return { x: a.x + (b.x - a.x) * f, y, z: a.z + (b.z - a.z) * f };
    }
    d -= seg;
  }
  const last = pts[pts.length - 1]!;
  return { x: last.x, y, z: last.z };
}

/** The packet's opacity at progress `e`: it appears over the first tenth, holds, and fades out over the last fifth (0 at both ends). */
export function flightOpacity(e: number): number {
  if (!(e > 0) || !(e < 1)) return 0;
  if (e < 0.1) return e / 0.1;
  if (e > 0.8) return (1 - e) / 0.2;
  return 1;
}

/** The office's light (0..1) `since` seconds after a packet landed: a quick rise, then a soft fall to nothing. */
export function pulseLevel(since: number): number {
  if (!(since > 0) || since >= PULSE_LEN_S) return 0;
  if (since < PULSE_RISE_S) return since / PULSE_RISE_S;
  const f = 1 - (since - PULSE_RISE_S) / (PULSE_LEN_S - PULSE_RISE_S);
  return f * f;
}
