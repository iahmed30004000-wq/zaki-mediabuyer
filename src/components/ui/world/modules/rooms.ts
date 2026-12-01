/**
 * LANE W1-scene-env — a room for every system: floor, walls, brand panel, the room's own desk with its monitor (a `ScreenSlot` of kind `desk`), a plant, the angled sign (name, and the logo or the icon: repaint when `state.systems[].logoUrl` changes), a hit box
 * (`userData.room`). Fills `ctx.rooms[key]` (the `RoomHandle`; `props` starts empty — the props lane fills it). The sign says «⚡ انقطعت الوصلة» / «✓ رجعت الوصلة» from `roomPhase`, repainted only when the mode changes.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from "three";
import { U, wx, wz } from "@/core/world-map";
import { roomPhase } from "@/core/world-state";
import { mixHex, mat, rbox } from "../draw";
import { desk, plant } from "../env/parts";
import { disposeSign, initSign, paintSign, refreshSign, repaintSign } from "../env/sign";
import { signMode, signSignature } from "../env/sign-mode";
import type { WorldSystemView } from "@/core/world";
import type { RoomHandle, WorldContext, WorldModule } from "../types";

/** What the sign was last drawn from, per room. */
const DRAWN = new Map<string, string>();

function build(ctx: WorldContext, s: WorldSystemView): RoomHandle | null {
  const r = ctx.layout.rooms[s.key];
  if (!r) return null;
  const col = s.color;
  const g = new Group();
  g.name = `room:${s.key}`;
  const x = wx(r.x + r.w / 2);
  const z = wz(r.y + r.h / 2);
  const w = r.w * U;
  const d = r.h * U;

  g.add(rbox(w, 0.36, d, 0.18, mat(mixHex(col, "#ffffff", 0.72)), x, 0.18, z));
  const floorMat = mat(mixHex(col, "#ffffff", 0.35));
  g.add(rbox(w - 0.9, 0.04, d - 1.2, 0.4, floorMat, x, 0.38, z + 0.1));
  const wall = mat("#FFFFFF");
  g.add(rbox(w, 1.7, 0.2, 0.08, wall, x, 1.2, z - d / 2 + 0.1));
  g.add(rbox(0.2, 1.7, d * 0.62, 0.08, wall, x - w / 2 + 0.1, 1.2, z - d / 2 + d * 0.31));
  g.add(rbox(0.2, 1.7, d * 0.62, 0.08, wall, x + w / 2 - 0.1, 1.2, z - d / 2 + d * 0.31));
  const brandMat = new MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15, roughness: 0.3 });
  g.add(rbox(w * 0.42, 0.9, 0.04, 0.02, brandMat, x - 0.1, 1.35, z - d / 2 + 0.22));

  // the room's own desk and its monitor (the screens lane paints it), and a plant
  const monitor = desk(g, x + w / 2 - 1.6, z - d / 2 + 1.15, col);
  plant(g, x - w / 2 + 0.6, z - d / 2 + 0.6, 1);

  // the angled sign over the back wall
  const sign = new Mesh(new PlaneGeometry(4, 1.17), new MeshBasicMaterial({ transparent: true }));
  sign.name = "sign";
  sign.position.set(x - 0.2, 2.55, z - d / 2 + 0.25);
  sign.rotation.x = -0.45;
  g.add(sign);

  // the tap target of the whole room
  const hit = new Mesh(new BoxGeometry(w, 2, d), new MeshBasicMaterial({ visible: false }));
  hit.position.set(x, 1, z);
  hit.userData = { room: s.key };
  g.add(hit);
  ctx.hits.push(hit);

  ctx.scene.add(g);
  const room: RoomHandle = {
    key: s.key,
    color: col,
    x,
    z,
    w,
    d,
    group: g,
    floorMat,
    brandMat,
    sign,
    screens: [{ mesh: monitor, kind: "desk" }],
    props: { leds: [], bulb: null, panelLed: null, panel: null, pole: null },
  };
  initSign(room, s.name);
  return room;
}

/** Paints the signs that changed: the pictures when the name, logo or icon changed, the words when the mode changed. */
function syncSigns(ctx: WorldContext): void {
  for (const s of ctx.state.systems) {
    const room = ctx.rooms[s.key];
    if (!room) continue;
    const sig = signSignature(s.name, s.logoUrl, s.icon, s.color);
    if (DRAWN.get(s.key) !== sig) {
      DRAWN.set(s.key, sig);
      void refreshSign(room, ctx, s.name, s.icon, s.logoUrl).then(() => paintSign(room, ctx, signMode(roomPhase(ctx.state, s.key).phase)));
    }
    paintSign(room, ctx, signMode(roomPhase(ctx.state, s.key).phase));
  }
}

/** How long one turn of building rooms may last before it hands the thread back (ms). */
export const ROOMS_SLICE_MS = 12;
const nowMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
/** the world each `init` is building for: a newer `init` (or `dispose`) makes the older one stop */
const building = new WeakMap<WorldContext, symbol>();

export const roomsModule: WorldModule = {
  id: "rooms",
  /**
   * The rooms come AFTER the first frame (the host runs this one with the later modules: the office is what the first frame shows, the street is off-screen at the default camera), room by room, giving the thread back between turns of more than `ROOMS_SLICE_MS`.
   * Every module reads `ctx.rooms` lazily (a room that is not there yet is skipped, and each frame looks again), so a room that arrives a moment later is picked up by itself. A fast machine finishes in one turn.
   */
  async init(ctx) {
    DRAWN.clear();
    const mine = Symbol("rooms");
    building.set(ctx, mine);
    let turnStart = nowMs();
    for (const s of ctx.state.systems) {
      if (building.get(ctx) !== mine) return;
      const room = build(ctx, s);
      if (room) ctx.rooms[s.key] = room;
      if (nowMs() - turnStart > ROOMS_SLICE_MS) {
        await new Promise<void>((res) => setTimeout(res, 0));
        turnStart = nowMs();
      }
    }
    if (building.get(ctx) !== mine) return;
    syncSigns(ctx);
    // the face of the site may arrive after the first paint: draw the signs again once it is there
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        for (const room of Object.values(ctx.rooms)) repaintSign(room);
      });
    }
  },
  update(ctx) {
    syncSigns(ctx);
  },
  dispose(ctx) {
    building.delete(ctx);
    for (const room of Object.values(ctx.rooms)) disposeSign(room);
    DRAWN.clear();
  },
};
