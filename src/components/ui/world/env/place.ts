/**
 * LANE W1-scene-env — where the trees, the street lamps and the section labels stand (pure: the same layout always gives the same places, all inside the strip of grass on both sides of the map). The mockup's loop, as a function.
 */
import { MW, U, wx, wz, type MapLayout } from "@/core/world-map";

export interface TreeSpot {
  x: number;
  z: number;
  /** the scale of the tree */
  s: number;
}
export interface LampSpot {
  x: number;
  z: number;
}
export interface LabelSpot {
  title: string;
  x: number;
  z: number;
}

/** How far apart the rows of trees and lamps are (world units). */
export const ROW_STEP = 7;
/** The half width of the map in world units, and how far the trees stand outside it. */
export const HALF_W = (MW * U) / 2;
export const TREE_OUT = 1.2;

/** The z of the first row (a bit below the office) and the end of the street. */
const startZ = (L: MapLayout): number => wz(L.home.y + L.home.h) + 1.5;
const endZ = (L: MapLayout): number => L.H * U;

/** The z of every row of trees and lamps along the street. */
export function rowZs(L: MapLayout): number[] {
  const out: number[] = [];
  for (let z = startZ(L); z < endZ(L); z += ROW_STEP) out.push(z);
  return out;
}

/** Two trees a row, one on each side, the right one a bit lower. */
export function treePlacements(L: MapLayout): TreeSpot[] {
  return rowZs(L).flatMap((z) => [
    { x: -HALF_W - TREE_OUT, z, s: 1.1 },
    { x: HALF_W + TREE_OUT, z: z + 3, s: 1 },
  ]);
}

/** Two street lamps a row, on the edges of the street. */
export function lampPlacements(L: MapLayout): LampSpot[] {
  return rowZs(L).flatMap((z) => [
    { x: -HALF_W + 0.2, z: z + 3.5 },
    { x: HALF_W - 0.2, z },
  ]);
}

/** Where the label of each section hangs (at the far end of its row, low over the street). */
export function labelPlacements(L: MapLayout): LabelSpot[] {
  return L.labels.map((l) => ({ title: l.title, x: wx(MW - 12) - 2.4, z: wz(l.y + 12) }));
}

/** The street under a room's lane: a thin slab as wide as the room and a little more. */
export function streetSlab(L: MapLayout, key: string): { x: number; z: number; w: number; d: number } | null {
  const r = L.rooms[key];
  if (!r) return null;
  return { x: wx(r.x + r.w / 2), z: wz(r.cy), w: r.w * U + 1.4, d: 2.1 };
}
