/**
 * LANE W3-room-props — what stands in a room (the static geometry of `w3RoomFx`): the server rack with its twelve LEDs, the desk lamp, three standing workstations (monitors are `ScreenSlot`s of kind `station`), the power panel, the pole.
 * Pushes the slots into `ctx.rooms[k].screens` and fills `ctx.rooms[k].props` (leds, bulb, panelLed, panel, pole). `update` paints the LEDs, the bulb and the panel LED from the room's phase in the database (`roomPhase`): working → the rack runs and
 * the lamp takes the desk's colour; idle → calm and dim; outage → red, lamp off; fix → green. The patterns are pure functions of (phase, index, time) in `props/state.ts`; nothing here runs on a clock of its own.
 * Owned paths: this file and `../props/**`.
 */
import * as THREE from "three";
import { roomPhase } from "@/core/world-state";
import type { WorldContext, WorldModule } from "../types";
import { buildDesk, buildLamp, buildPanel, buildPole, buildRack, buildStations } from "../props/build";
import { boxOf } from "../props/place";
import { ledState, lampState, panelLedState, seedOf, toneGlow, type Glow } from "../props/state";

interface Painted {
  c: string;
  i: number;
}
const painted = new WeakMap<THREE.MeshStandardMaterial, Painted>();
/** Sets a material's emissive only when it changed (a rack is twelve materials, every frame). */
function paint(m: THREE.MeshStandardMaterial, g: Glow): void {
  const was = painted.get(m);
  if (was && was.c === g.color && was.i === g.intensity) return;
  if (!was || was.c !== g.color) m.emissive.set(g.color);
  m.emissiveIntensity = g.intensity;
  painted.set(m, { c: g.color, i: g.intensity });
}

interface Mine {
  groups: THREE.Group[];
  seeds: Record<string, number>;
}
/** per world (the module object is shared by every world on the page) */
const mine = new WeakMap<WorldContext, Mine>();

/** How long one turn of building may last before it hands the thread back (ms): the page stays alive (the picture swaps, the buttons answer) while the racks and lamps of every room come in. */
export const PROPS_SLICE_MS = 12;
const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

export const roomPropsModule: WorldModule = {
  id: "room-props",
  /**
   * Builds the props room by room, and gives the thread back between turns of more than `PROPS_SLICE_MS` (a room that has none yet draws nothing and its `update` finds empty props, so a frame between two rooms is correct). A fast machine finishes in one turn, as before.
   * Stops quietly if the world is gone meanwhile.
   */
  async init(ctx: WorldContext) {
    const me: Mine = { groups: [], seeds: {} };
    mine.set(ctx, me);
    let turnStart = nowMs();
    for (const [key, room] of Object.entries(ctx.rooms)) {
      if (mine.get(ctx) !== me) return;
      const b = boxOf(ctx.layout, key) ?? { x: room.x, z: room.z, w: room.w, d: room.d };
      const g = new THREE.Group();
      g.name = `props:${key}`;
      room.group.add(g);
      me.groups.push(g);
      me.seeds[key] = seedOf(key);
      const rack = buildRack(g, b);
      room.props.leds = rack.leds;
      room.props.bulb = buildLamp(g, b, room.color);
      const panel = buildPanel(g, b);
      room.props.panelLed = panel.led;
      room.props.panel = panel.at;
      room.props.pole = buildPole(g, b);
      room.screens.push(...buildStations(g, ctx.layout, key));
      if (!room.screens.some((s) => s.kind === "desk")) room.screens.push(buildDesk(g, b, room.color));
      if (nowMs() - turnStart > PROPS_SLICE_MS) {
        await new Promise<void>((res) => setTimeout(res, 0));
        turnStart = nowMs();
      }
    }
  },
  update(ctx, _dt, t) {
    const time = ctx.opts.reducedMotion ? 0 : t;
    for (const [key, room] of Object.entries(ctx.rooms)) {
      const { phase, workers } = roomPhase(ctx.state, key);
      const seed = mine.get(ctx)?.seeds[key] ?? 0;
      room.props.leds.forEach((m, i) => paint(m, ledState(phase, i, time, seed)));
      const first = workers.length ? ctx.state.desks.find((d) => d.key === workers[0]) : undefined;
      if (room.props.bulb) paint(room.props.bulb, lampState(phase, first ? toneGlow(first.tone) : null));
      if (room.props.panelLed) paint(room.props.panelLed, panelLedState(phase, time));
    }
  },
  dispose(ctx) {
    for (const g of mine.get(ctx)?.groups ?? []) g.removeFromParent();
    mine.delete(ctx);
  },
};
