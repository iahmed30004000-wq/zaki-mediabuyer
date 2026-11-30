/**
 * LANE W3-room-props — THE GEOMETRY of what stands in a room (the static part of the mockup's `w3RoomFx` and `w3Desk`): rack with twelve LEDs, desk lamp with a bulb, power panel with its LED and bolt, the pole behind the wall, the three standing
 * workstations. Builders return the meshes and the parts the module drives; they colour nothing (the module paints from the phase). Three.js r170; hex colours are written as they are.
 */
import * as THREE from "three";
import { box, cyl, mat, rbox, sph, textSprite } from "../draw";
import type { ScreenSlot } from "../types";
import { bulbAt, deskAt, ledPositions, panelAt, poleAt, rackAt, rackSize, stationAt, STATION_COUNT, type Box } from "./place";
import type { MapLayout } from "@/core/world-map";
import { GREEN, PANEL_OK, WARM } from "./state";

const DARK = "#23273A";

export interface RackParts {
  leds: THREE.MeshStandardMaterial[];
}
export function buildRack(g: THREE.Group, b: Box): RackParts {
  const r = rackAt(b);
  g.add(rbox(rackSize.w, rackSize.h, rackSize.d, 0.05, mat("#1E2236", { roughness: 0.45, metalness: 0.3 }), r.x, 1.24, r.z));
  for (let i = 0; i < 4; i++) g.add(box(0.58, 0.04, 0.02, mat("#3B4262"), r.x, 0.7 + i * 0.36, r.z + 0.32, false));
  const leds = ledPositions(b).map((p) => {
    const m = new THREE.MeshStandardMaterial({ color: "#7CFFD4", emissive: GREEN, emissiveIntensity: 1 });
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), m);
    l.position.set(p.x, p.y, p.z);
    g.add(l);
    return m;
  });
  return { leds };
}

/** The desk lamp: base, arm, shade (the room's colour) and the bulb. */
export function buildLamp(g: THREE.Group, b: Box, roomColor: string): THREE.MeshStandardMaterial {
  const d = deskAt(b);
  const dark = mat("#2A2F48");
  g.add(cyl(0.12, 0.14, 0.05, dark, d.x - 0.78, 1.1, d.z - 0.1, 14));
  const arm = cyl(0.025, 0.025, 0.62, dark, d.x - 0.72, 1.4, d.z - 0.12, 6);
  arm.rotation.z = -0.35;
  g.add(arm);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 18, 1, true), mat(roomColor, { side: THREE.DoubleSide }));
  shade.position.set(d.x - 0.6, 1.68, d.z - 0.1);
  shade.rotation.z = 0.5;
  g.add(shade);
  const bulb = new THREE.MeshStandardMaterial({ color: "#FFF6D8", emissive: WARM, emissiveIntensity: 1.4 });
  const p = bulbAt(b);
  g.add(sph(0.07, bulb, p.x, p.y, p.z, 10, 8));
  return bulb;
}

export interface PanelParts {
  led: THREE.MeshStandardMaterial;
  at: THREE.Vector3;
}
export function buildPanel(g: THREE.Group, b: Box): PanelParts {
  const p = panelAt(b);
  g.add(rbox(0.44, 0.58, 0.1, 0.03, mat("#C9CED9", { metalness: 0.3, roughness: 0.4 }), p.x, 1.6, p.z));
  const led = new THREE.MeshStandardMaterial({ color: "#7CFFD4", emissive: PANEL_OK, emissiveIntensity: 1.2 });
  g.add(sph(0.045, led, p.x + 0.12, 1.78, p.z + 0.06, 8, 6));
  const bolt = textSprite("⚡", { fs: 40, h: 0.26, bg: "rgba(0,0,0,0)", fg: "#E6A100", pad: 2 });
  bolt.position.set(p.x - 0.06, 1.6, p.z + 0.07);
  g.add(bolt);
  return { led, at: new THREE.Vector3(p.x, 1.6, p.z + 0.08) };
}

/** The pole behind the back wall: a post, a cross arm and two glass insulators. Returns the point the lines are tied to. */
export function buildPole(g: THREE.Group, b: Box): THREE.Vector3 {
  const p = poleAt(b);
  g.add(cyl(0.07, 0.09, 3.5, mat("#7A5F46"), p.x, 1.75, p.z, 8));
  g.add(box(0.9, 0.07, 0.07, mat("#5B4634"), p.x, 3.35, p.z, true));
  for (const o of [-0.35, 0.35]) g.add(cyl(0.035, 0.035, 0.12, mat("#9FE3F0"), p.x + o, 3.45, p.z, 8));
  return new THREE.Vector3(p.x, 3.42, p.z);
}

/** A standing workstation's table, stem, base and monitor; returns the screen as a slot (the screens lane paints it). */
function buildStation(g: THREE.Group, x: number, z: number): ScreenSlot {
  g.add(rbox(0.95, 0.06, 0.46, 0.03, mat("#F4F1EA"), x, 1.18, z));
  g.add(cyl(0.05, 0.07, 0.8, mat("#9AA4B6"), x, 0.78, z, 8));
  g.add(rbox(0.5, 0.04, 0.36, 0.02, mat("#C9CED9"), x, 0.4, z));
  g.add(rbox(0.66, 0.42, 0.04, 0.02, mat(DARK), x, 1.5, z - 0.14));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), new THREE.MeshBasicMaterial({ color: "#11152A" }));
  m.position.set(x, 1.5, z - 0.115);
  g.add(m);
  g.add(cyl(0.025, 0.025, 0.12, mat(DARK), x, 1.27, z - 0.14, 6));
  return { mesh: m, kind: "station" };
}
export function buildStations(g: THREE.Group, L: MapLayout, key: string): ScreenSlot[] {
  return Array.from({ length: STATION_COUNT }, (_, i) => {
    const s = stationAt(L, key, i);
    return buildStation(g, s.x, s.z);
  });
}

/** The room's own desk, only for when the rooms lane did not build one (its monitor is the `desk` slot). */
export function buildDesk(g: THREE.Group, b: Box, roomColor: string): ScreenSlot {
  const p = deskAt(b);
  const d = new THREE.Group();
  d.position.set(p.x, 0, p.z);
  d.add(rbox(1.9, 0.1, 0.9, 0.04, mat("#F4F1EA"), 0, 1.02, 0));
  for (const [x, z] of [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]] as const) d.add(cyl(0.035, 0.035, 0.72, mat("#9AA4B6"), x, 0.64, z, 8));
  d.add(rbox(1.1, 0.66, 0.06, 0.03, mat(DARK), 0, 1.55, -0.28));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.56), new THREE.MeshBasicMaterial({ color: roomColor }));
  scr.position.set(0, 1.55, -0.245);
  d.add(scr);
  d.add(cyl(0.04, 0.04, 0.2, mat(DARK), 0, 1.15, -0.28, 8));
  const ch = mat("#3B4262");
  d.add(rbox(0.62, 0.1, 0.6, 0.05, ch, 0, 0.62, 0.75));
  d.add(rbox(0.62, 0.7, 0.1, 0.05, ch, 0, 1.02, 1.02));
  d.add(cyl(0.04, 0.04, 0.5, mat("#9AA4B6"), 0, 0.34, 0.75, 8));
  g.add(d);
  return { mesh: scr, kind: "desk" };
}
