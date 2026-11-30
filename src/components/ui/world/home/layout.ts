/**
 * LANE W1-home-room — THE PLAN OF THE OFFICE, pure (no three.js): where every piece stands, in world units (the mockup's `w3Home2`), and the footprints a walker must not cross. `build.ts` draws from this plan; the tests check it.
 * The office is the rect `layout.home` of the map: its centre is (x, z), it is `w` wide and `d` deep; the wall is at the back (z − d/2), the door at the front (the lane in front of it, `doorPt`).
 */
import { U, doorPt, spotIn, wx, wz, type MapLayout, type Pt } from "@/core/world-map";

export interface Box2 {
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
export interface P3 {
  x: number;
  y: number;
  z: number;
}

export interface HomePlan {
  x: number;
  z: number;
  w: number;
  d: number;
  /** the wall TV (centre of its screen plane) */
  tv: P3;
  /** the three desks (their origin; the monitor stands at the back of each) */
  desks: { x: number; z: number }[];
  /** the monitor planes of the desks (centre) */
  monitors: P3[];
  sofa: { x: number; z: number };
  table: { x: number; z: number };
  bar: { x: number; z: number };
  lamps: { x: number; z: number }[];
  plants: { x: number; z: number; s: number }[];
  windows: number[];
  sign: P3;
  /** what the walkers must not cross, on the floor (the rug and the floor are not here) */
  blocks: Box2[];
  anchors: { steam: P3; home: P3; door: P3 };
}

export const HOME_COLOR = "#4D6BDB";
export const DESK_COUNT = 3;

const box = (name: string, x: number, z: number, hw: number, hd: number): Box2 => ({ name, x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });

export function homePlan(L: MapLayout): HomePlan {
  const r = L.home;
  const x = wx(r.x + r.w / 2);
  const z = wz(r.y + r.h / 2);
  const w = r.w * U;
  const d = r.h * U;
  const back = z - d / 2;
  const front = z + d / 2;
  const left = x - w / 2;
  const right = x + w / 2;
  const desks = Array.from({ length: DESK_COUNT }, (_, i) => ({ x: left + 4 + i * 4.6, z: back + 2.2 }));
  const sofa = { x: right - 3.4, z: front - 1.5 };
  const table = { x: right - 3.4, z: front - 3.1 };
  const bar = { x: left + 2.2, z: front - 1.2 };
  const lamps = [
    { x: left + 1.2, z: front - 3 },
    { x: right - 1.2, z: front - 3.6 },
  ];
  const plants = [
    { x: left + 0.8, z: back + 0.9, s: 1.4 },
    { x: right - 0.8, z: back + 0.9, s: 1.4 },
    { x: right - 0.9, z: front - 0.9, s: 1.1 },
  ];
  const blocks: Box2[] = [
    // a desk, the monitor at its back and the chair in front of it
    ...desks.map((p, i) => ({ ...box(`desk${i}`, p.x, p.z + 0.3, 0.95, 0.8), z0: p.z - 0.45, z1: p.z + 1.1 })),
    // the sofa with its two arms, the coffee table, the coffee bar
    { ...box("sofa", sofa.x, sofa.z, 1.85, 0.7), z0: sofa.z - 0.55, z1: sofa.z + 0.65 },
    box("table", table.x, table.z, 0.8, 0.45),
    box("bar", bar.x, bar.z, 1.3, 0.4),
    ...lamps.map((p, i) => box(`lamp${i}`, p.x, p.z, 0.3, 0.3)),
    ...plants.map((p, i) => box(`plant${i}`, p.x, p.z, 0.3 * p.s, 0.3 * p.s)),
  ];
  const door = doorPt(L, "home");
  return {
    x, z, w, d,
    tv: { x: left + 3 + (2 * (w - 6)) / 4, y: 1.55, z: back + 0.37 },
    desks,
    monitors: desks.map((p) => ({ x: p.x, y: 1.55, z: p.z - 0.245 })),
    sofa, table, bar, lamps, plants,
    windows: [0, 1, 3, 4].map((i) => left + 3 + (i * (w - 6)) / 4),
    sign: { x, y: 3.1, z: back + 0.3 },
    blocks,
    // the steam rises over the coffee machine; the packets land at `home`; the walkers go out by `door`
    anchors: { steam: { x: left + 1.6, y: 1.9, z: front - 1.2 }, home: { x, y: 0.4, z }, door: { x: wx(door.x), y: 0, z: wz(door.y) } },
  };
}

/** Does the segment a→b (world units, on the floor) cross the box? (slab test) */
export function segmentHits(a: Pt, b: Pt, bx: Box2): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [p, q, lo, hi] of [[a.x, b.x, bx.x0, bx.x1], [a.y, b.y, bx.z0, bx.z1]] as const) {
    const dp = q - p;
    if (Math.abs(dp) < 1e-9) {
      if (p < lo || p > hi) return false;
      continue;
    }
    let u0 = (lo - p) / dp;
    let u1 = (hi - p) / dp;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0);
    t1 = Math.min(t1, u1);
    if (t0 > t1) return false;
  }
  return true;
}

/** Where the i-th one sitting in the office stands, in world units (the same spot the walker starts from). */
export function homeSpot(L: MapLayout, i: number): Pt {
  const p = spotIn(L, "home", i);
  return { x: wx(p.x), y: wz(p.y) };
}

/** The pieces a straight walk from the office spot `i` to the door crosses (empty = the way is free). */
export function crossedOnTheWay(L: MapLayout, plan: HomePlan, i: number): string[] {
  const a = homeSpot(L, i);
  const b = { x: plan.anchors.door.x, y: plan.anchors.door.z };
  return plan.blocks.filter((bx) => segmentHits(a, b, bx)).map((bx) => bx.name);
}
