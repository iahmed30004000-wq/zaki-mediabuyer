/**
 * LANE W3-packets-steam — the small living things: a data packet flies from a room to the office (an arc) once for each new `state.events.packets` id (never for one older than a few seconds: the first snapshot at page load does not replay the past), the steam over the coffee
 * (`ctx.anchors.steam`), and the swaying trees (`ctx.sway`). With `ctx.opts.reducedMotion`: no packets, no sway, and the steam stands still. The maths is in `../packets/*` (pure, tested); this file only draws it. Never an animation without a real event.
 */
import * as THREE from "three";
import type { WorldContext, WorldModule } from "../types";
import { PACKET_PLAY_WINDOW_S, refMsOf, takeNewPackets } from "../packets/play";
import { PULSE_LEN_S, PULSE_PEAK, arcHeight, flightDuration, flightOpacity, flightPath, flightPosition, pathLength, pulseLevel, type Pt2 } from "../packets/flight";
import { STEAM_ALPHA, STEAM_N, fillSteam, swayAngles } from "../packets/steam";
import type { WorldSnapshot } from "@/core/world";

/** packets in the air at once (a burst of more waits its turn: the extra ones are dropped, never queued) */
const POOL = 8;
/** steam frozen at this moment when the owner asked for less motion */
const STEAM_STILL_T = 2;
const STEAM_STILL_ALPHA = 0.25;

interface Flight {
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  active: boolean;
  e: number;
  dur: number;
  arcH: number;
  path: Pt2[];
}
interface Pulse {
  t0: number;
  color: THREE.Color;
}
interface Steam {
  points: THREE.Points;
  pos: Float32Array;
  col: Float32Array;
  attr: { pos: THREE.BufferAttribute; col: THREE.BufferAttribute };
  base: { x: number; y: number; z: number };
  still: boolean;
  map: THREE.Texture | null;
}
interface State {
  group: THREE.Group;
  geo: THREE.SphereGeometry;
  haloGeo: THREE.SphereGeometry;
  flights: Flight[];
  light: THREE.PointLight;
  pulses: Pulse[];
  played: Set<string>;
  seen: WorldSnapshot | null;
  clock: number;
  steam: Steam | null;
  base: WeakMap<THREE.Object3D, { x: number; z: number }>;
  swayed: Set<THREE.Object3D>;
}

const STATES = new WeakMap<WorldContext, State>();

/** a soft round dot for a wisp (browser only) */
function dotTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  if (!g) return null;
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSteam(ctx: WorldContext, s: State): void {
  const a = ctx.anchors.steam;
  if (!a || s.steam) return;
  const pos = new Float32Array(STEAM_N * 3);
  const col = new Float32Array(STEAM_N * 4);
  const geo = new THREE.BufferGeometry();
  const pAttr = new THREE.BufferAttribute(pos, 3);
  const cAttr = new THREE.BufferAttribute(col, 4);
  geo.setAttribute("position", pAttr);
  geo.setAttribute("color", cAttr);
  const map = dotTexture();
  const mat = new THREE.PointsMaterial({ color: "#ffffff", size: 0.26, map, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  s.group.add(points);
  const base = { x: a.x, y: a.y, z: a.z };
  s.steam = { points, pos, col, attr: { pos: pAttr, col: cAttr }, base, still: false, map };
}

function launch(ctx: WorldContext, s: State, p: { system: string; color: string }): void {
  const room = ctx.rooms[p.system];
  const home = ctx.anchors.home ?? (ctx.home ? new THREE.Vector3(ctx.home.x, 0, ctx.home.z) : null);
  if (!room || !home) return;
  const f = s.flights.find((x) => !x.active);
  if (!f) return;
  const path = flightPath(ctx.layout, p.system, { x: room.x, z: room.z }, { x: home.x, z: home.z });
  const len = pathLength(path);
  f.path = path;
  f.dur = flightDuration(len);
  f.arcH = arcHeight(len);
  f.e = 0;
  f.active = true;
  f.coreMat.color.set(p.color);
  f.haloMat.color.set(p.color);
  f.core.visible = false;
}

function stepFlights(s: State, dt: number): void {
  for (const f of s.flights) {
    if (!f.active) continue;
    f.e += dt / f.dur;
    if (f.e >= 1) {
      f.active = false;
      f.core.visible = false;
      s.pulses.push({ t0: s.clock, color: f.coreMat.color.clone() });
      continue;
    }
    const q = flightPosition(f.path, f.e, f.arcH);
    f.core.position.set(q.x, q.y, q.z);
    const o = flightOpacity(f.e);
    f.coreMat.opacity = o;
    f.haloMat.opacity = o * 0.28;
    f.core.visible = o > 0;
  }
}

function stepLight(ctx: WorldContext, s: State): void {
  s.pulses = s.pulses.filter((p) => s.clock - p.t0 < PULSE_LEN_S);
  let best = 0;
  for (const p of s.pulses) {
    const l = pulseLevel(s.clock - p.t0);
    if (l >= best) {
      best = l;
      s.light.color.copy(p.color);
    }
  }
  s.light.intensity = best * PULSE_PEAK;
  const h = ctx.anchors.home;
  if (h) s.light.position.set(h.x, h.y + 2.4, h.z);
}

export const packetsSteamModule: WorldModule = {
  id: "packets-steam",

  init(ctx) {
    const group = new THREE.Group();
    group.name = "packets-steam";
    ctx.scene.add(group);
    const geo = new THREE.SphereGeometry(0.2, 14, 10);
    const haloGeo = new THREE.SphereGeometry(0.38, 14, 10);
    const flights: Flight[] = [];
    for (let i = 0; i < POOL; i++) {
      const coreMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const haloMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const core = new THREE.Mesh(geo, coreMat);
      core.add(new THREE.Mesh(haloGeo, haloMat));
      core.visible = false;
      core.renderOrder = 6;
      group.add(core);
      flights.push({ core, coreMat, haloMat, active: false, e: 0, dur: 1, arcH: 3, path: [] });
    }
    // one light, always in the scene (adding or removing a light mid-frame would rebuild every shader); it only changes its intensity
    const light = new THREE.PointLight("#ffffff", 0, 14, 1.6);
    group.add(light);
    const s: State = { group, geo, haloGeo, flights, light, pulses: [], played: new Set(), seen: null, clock: 0, steam: null, base: new WeakMap(), swayed: new Set() };
    STATES.set(ctx, s);
    makeSteam(ctx, s);
  },

  update(ctx, dt, t) {
    const s = STATES.get(ctx);
    if (!s) return;
    const reduce = ctx.opts.reducedMotion;
    s.clock += dt;

    // new real events: played once by id, and only if young (the snapshot's own clock)
    if (ctx.state !== s.seen) {
      s.seen = ctx.state;
      const fresh = takeNewPackets(ctx.state.events.packets, s.played, refMsOf(ctx.state.at), PACKET_PLAY_WINDOW_S);
      if (!reduce) for (const p of fresh) launch(ctx, s, p);
    }
    stepFlights(s, dt);
    stepLight(ctx, s);

    // steam: always on, calm; frozen and fainter when the owner asked for less motion
    if (!s.steam) makeSteam(ctx, s);
    const st = s.steam;
    if (st) {
      if (reduce) {
        if (!st.still) {
          fillSteam(st.pos, st.col, STEAM_N, STEAM_STILL_T, st.base, STEAM_STILL_ALPHA);
          st.attr.pos.needsUpdate = st.attr.col.needsUpdate = true;
          st.still = true;
        }
      } else {
        st.still = false;
        fillSteam(st.pos, st.col, STEAM_N, t, st.base, STEAM_ALPHA);
        st.attr.pos.needsUpdate = st.attr.col.needsUpdate = true;
      }
    }

    // trees: a small lean on top of the rotation each was built with
    if (!reduce) {
      ctx.sway.forEach((o, i) => {
        let b = s.base.get(o);
        if (!b) {
          b = { x: o.rotation.x, z: o.rotation.z };
          s.base.set(o, b);
        }
        const a = swayAngles(i, t);
        o.rotation.x = b.x + a.x;
        o.rotation.z = b.z + a.z;
        s.swayed.add(o);
      });
    }
  },

  dispose(ctx) {
    const s = STATES.get(ctx);
    if (!s) return;
    for (const o of s.swayed) {
      const b = s.base.get(o);
      if (b) {
        o.rotation.x = b.x;
        o.rotation.z = b.z;
      }
    }
    ctx.scene.remove(s.group);
    s.geo.dispose();
    s.haloGeo.dispose();
    for (const f of s.flights) {
      f.coreMat.dispose();
      f.haloMat.dispose();
    }
    if (s.steam) {
      s.steam.points.geometry.dispose();
      (s.steam.points.material as THREE.Material).dispose();
      s.steam.map?.dispose();
    }
    s.light.dispose();
    STATES.delete(ctx);
  },
};
