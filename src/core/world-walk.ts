/**
 * LEGO · W1/W2 — WHO WALKS WHERE (the mockup's `mapStep`, goal-driven): a walker is told by the site where he is working now (a system, or nothing); he walks there along the lanes, works at his spot while it lasts, and walks back to the office when it ends.
 * A walker whose link to the system is cut stops at its door (blocked) until the site says he is somewhere else. Nobody wanders and nobody walks without a reason: an idle one sits where he sits. Pure; time is the only thing passed in.
 */
import { doorPt, pathTo, spotIn, type MapLayout, type Pt } from "./world-map";

export type Phase = "rest" | "walk" | "work" | "blocked";

/** What the site knows about a desk now: where it is working (a system key, or null = nothing), and whether the door is shut for it. */
export interface Want {
  at: string | null;
  blocked: boolean;
}

export interface Walker {
  x: number;
  y: number;
  /** its place in the office */
  home: Pt;
  /** the room (or «home») it is in, or going to */
  at: string;
  /** the room it was working in when the walk started, for the door it leaves by */
  from: string;
  phase: Phase;
  path: Pt[];
  /** −1 faces left, 1 right (the 2D look; the 3D one turns to where it goes) */
  dir: 1 | -1;
  want: Want;
}

export function newWalker(home: Pt): Walker {
  return { x: home.x, y: home.y, home, at: "home", from: "home", phase: "rest", path: [], dir: 1, want: { at: null, blocked: false } };
}

export const WALK_SPEED = 46;

/** How many are at a room already (to give each one a spot of his own). */
export type Occupancy = (room: string) => number;

/**
 * One tick. `want` is what the site says now. Returns the same walker (changed in place).
 */
export function stepWalker(w: Walker, want: Want, dt: number, L: MapLayout, occ: Occupancy = () => 0): Walker {
  const target = want.at && L.rooms[want.at] ? want.at : null;
  const changed = w.want.at !== (target ?? null) || w.want.blocked !== (target ? want.blocked : false);
  w.want = { at: target, blocked: target ? want.blocked : false };

  if (changed) {
    // a new instruction: walk to the room (or to its shut door), or back to the office
    const goal = target ?? "home";
    const blocked = w.want.blocked && goal !== "home";
    if (w.phase !== "walk" && w.at === goal) {
      // already there and standing: only the phase changes
      w.phase = goal === "home" ? "rest" : blocked ? "blocked" : "work";
      w.path = [];
    } else {
      const spot = goal === "home" ? w.home : blocked ? undefined : spotIn(L, goal, occ(goal) % 3);
      const path = pathTo(L, w.at, goal, spot);
      if (blocked) {
        const d = doorPt(L, goal);
        path[path.length - 1] = { x: d.x, y: d.y + 2 };
      }
      w.from = w.at;
      w.at = goal;
      w.path = path;
      w.phase = "walk";
    }
  }

  if (w.phase === "walk") {
    let need = WALK_SPEED * dt;
    while (need > 0 && w.path.length) {
      const p = w.path[0]!;
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const d = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.5) w.dir = dx < 0 ? -1 : 1;
      if (d <= need) {
        w.x = p.x;
        w.y = p.y;
        w.path.shift();
        need -= d;
      } else {
        w.x += (dx / d) * need;
        w.y += (dy / d) * need;
        need = 0;
      }
    }
    if (!w.path.length) w.phase = w.at === "home" ? "rest" : w.want.blocked ? "blocked" : "work";
  }
  return w;
}
