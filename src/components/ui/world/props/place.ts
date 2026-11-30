/**
 * LANE W3-room-props — WHERE THE PROPS STAND (pure, world units): the mockup's offsets from a room's centre and size, and the three standing workstations placed with `spotIn` of the map. Every position lies inside the room, except the pole,
 * which stands outside its back wall.
 */
import { spotIn, wx, wz, type MapLayout } from "@/core/world-map";
import { LED_COUNT } from "./state";

export interface Box {
  x: number;
  z: number;
  w: number;
  d: number;
}
export interface Spot {
  x: number;
  z: number;
}

/** The room's box in world units, from its map rectangle. */
export function boxOf(L: MapLayout, key: string): Box | null {
  const r = L.rooms[key];
  return r ? { x: wx(r.x + r.w / 2), z: wz(r.y + r.h / 2), w: r.w * 0.1, d: r.h * 0.1 } : null;
}

export const rackSize = { w: 0.7, h: 1.7, d: 0.62 } as const;

/** The server rack's centre (against the back wall, at the start side). */
export const rackAt = (b: Box): Spot => ({ x: b.x - b.w / 2 + 1.35, z: b.z - b.d / 2 + 0.62 });
/** The room's own desk (the rooms lane builds it here: the lamp stands beside it). */
export const deskAt = (b: Box): Spot => ({ x: b.x + b.w / 2 - 1.6, z: b.z - b.d / 2 + 1.15 });
/** The lamp's base, and its bulb, relative to the desk. */
export const lampBase = (b: Box): Spot => ({ x: deskAt(b).x - 0.78, z: deskAt(b).z - 0.1 });
export const bulbAt = (b: Box): { x: number; y: number; z: number } => ({ x: deskAt(b).x - 0.62, y: 1.62, z: deskAt(b).z - 0.1 });
/** The power panel on the back wall. */
export const panelAt = (b: Box): Spot => ({ x: b.x + b.w / 2 - 0.55, z: b.z - b.d / 2 + 0.27 });
/** The pole behind the back wall. */
export const poleAt = (b: Box): Spot => ({ x: b.x + b.w / 2 - 0.25, z: b.z - b.d / 2 - 0.45 });

/** LED `i` (0…11): four to a row, three rows, on the rack's face. */
export function ledAt(b: Box, i: number): { x: number; y: number; z: number } {
  const r = rackAt(b);
  return { x: r.x - 0.22 + (i % 4) * 0.09, y: 0.8 + Math.floor(i / 4) * 0.36, z: r.z + 0.33 };
}
export const ledPositions = (b: Box): { x: number; y: number; z: number }[] => Array.from({ length: LED_COUNT }, (_, i) => ledAt(b, i));

/** The i-th standing workstation (0…2), where the i-th one working in the room stands, a little behind him. */
export function stationAt(L: MapLayout, key: string, i: number): Spot {
  const s = spotIn(L, key, i);
  return { x: wx(s.x), z: wz(s.y) - 0.62 };
}
export const STATION_COUNT = 3;
export const stationHalf = { w: 0.475, d: 0.23 } as const;
