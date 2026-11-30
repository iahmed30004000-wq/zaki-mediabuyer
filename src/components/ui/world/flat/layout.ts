/**
 * LANE W6-perf-fallback — the flat map as numbers (pure, no React): from the snapshot, which room is in which phase and where every desk stands, in the map's own units (`@/core/world-map`: 390 wide). Nobody walks here: a desk stands where the site says he is
 * (in the room he is working on, at the shut door when his link is cut, else in the office). The drawing is `flat-map.tsx`; the tests are tests/world-perf.test.ts.
 */
import { MW, doorPt, mapLayout, sectionsFor, spotIn, type MapLayout, type Rect } from "@/core/world-map";
import { roomPhase, type RoomPhase } from "@/core/world-state";
import type { WorldDeskView, WorldSnapshot } from "@/core/world";

/** How many stand inside one room (its spots are three side by side); the rest are counted («+٢»). */
export const ROOM_SPOTS = 3;
/** How many fit in the office: six to a row, three rows. */
export const HOME_SPOTS = 18;

export type FlatState = "working" | "cut" | "ready" | "off";

export interface FlatPerson {
  key: string;
  name: string;
  kind: WorldDeskView["kind"];
  tone: number;
  state: FlatState;
  /** where his feet are */
  x: number;
  y: number;
}

export interface FlatRoom {
  key: string;
  name: string;
  icon: string;
  color: string;
  rect: Rect;
  phase: RoomPhase;
  people: FlatPerson[];
  /** the ones working here that do not fit */
  more: number;
}

export interface FlatMap {
  W: number;
  H: number;
  layout: MapLayout;
  rooms: FlatRoom[];
  /** the ones in the office (and the ones switched off) */
  homePeople: FlatPerson[];
  labels: { title: string; y: number }[];
  /** the rooms with an outage now, in the order of the map */
  outages: { key: string; name: string }[];
}

const stateOf = (d: WorldDeskView, inRoom: boolean): FlatState => (d.off ? "off" : d.blocked && inRoom ? "cut" : inRoom ? "working" : "ready");

/** Keeps a point inside the map. */
const clampX = (x: number): number => Math.max(10, Math.min(MW - 10, x));

function push(m: Map<string, WorldDeskView[]>, k: string, d: WorldDeskView): void {
  const a = m.get(k);
  if (a) a.push(d);
  else m.set(k, [d]);
}

export function flatMap(world: WorldSnapshot): FlatMap {
  const layout = mapLayout(sectionsFor(world.systems.map((s) => s.key)));
  const person = (d: WorldDeskView, x: number, y: number, inRoom: boolean): FlatPerson => ({ key: d.key, name: d.name, kind: d.kind, tone: d.tone, state: stateOf(d, inRoom), x, y });

  const inRoom = new Map<string, WorldDeskView[]>();
  const shut = new Map<string, WorldDeskView[]>();
  const home: WorldDeskView[] = [];
  for (const d of world.desks) {
    if (d.off || !d.at || !layout.rooms[d.at]) home.push(d);
    else push(d.blocked ? shut : inRoom, d.at, d);
  }

  const rooms: FlatRoom[] = world.systems
    .filter((s) => layout.rooms[s.key])
    .map((s) => {
      const rect = layout.rooms[s.key]!;
      const here = inRoom.get(s.key) ?? [];
      const people = here.slice(0, ROOM_SPOTS).map((d, i) => {
        const p = spotIn(layout, s.key, i);
        return person(d, p.x, p.y, true);
      });
      // the ones whose link is cut stand in the lane at the shut door, side by side
      const door = doorPt(layout, s.key);
      const stuck = (shut.get(s.key) ?? []).slice(0, ROOM_SPOTS).map((d, i) => person(d, clampX(door.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 26), door.y + 2, true));
      return { key: s.key, name: s.name, icon: s.icon, color: s.color, rect, phase: roomPhase(world, s.key).phase, people: [...people, ...stuck], more: Math.max(0, here.length - ROOM_SPOTS) };
    });

  const homePeople = home.slice(0, HOME_SPOTS).map((d, i) => {
    const p = spotIn(layout, "home", i);
    return person(d, p.x, p.y, false);
  });

  const order = layout.sections.flatMap((s) => s.keys);
  const outages = order.filter((k) => rooms.some((r) => r.key === k && r.phase === "outage")).map((k) => ({ key: k, name: rooms.find((r) => r.key === k)!.name }));
  return { W: MW, H: layout.H, layout, rooms, homePeople, labels: layout.labels, outages };
}
