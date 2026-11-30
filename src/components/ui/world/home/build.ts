/**
 * LANE W1-home-room — draws the office from its plan (`layout.ts`): floor, wall with windows, rug, TV, three desks with monitors, floor lamps, sofa and coffee table, the coffee bar, plants and the sign. Port of the mockup's `w3Home2`.
 * Returns the screen slots (the TV first, then the desks' monitors); the screens module paints them.
 */
import * as THREE from "three";
import { box, canvasTexture, cyl, fontFace, mat, rbox, rr } from "../draw";
import type { HomeHandle, ScreenSlot } from "../types";
import { HOME_COLOR, type HomePlan } from "./layout";

export const HOME_SIGN = "ذكي · المكتب";

function plant(g: THREE.Group, x: number, z: number, s = 1): void {
  g.add(rbox(0.5 * s, 0.5 * s, 0.5 * s, 0.08, mat("#E9E2D6"), x, 0.55 * s, z));
  const lf = mat("#3FAF6E", { roughness: 0.8 });
  const lf2 = mat("#2E9358", { roughness: 0.8 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * s, 10, 8), i % 2 ? lf : lf2);
    m.scale.set(1, 1.7, 0.55);
    m.position.set(x + Math.cos(a) * 0.16 * s, (0.95 + (i % 3) * 0.12) * s, z + Math.sin(a) * 0.16 * s);
    m.rotation.set(Math.sin(a) * 0.5, a, Math.cos(a) * 0.5);
    m.castShadow = true;
    g.add(m);
  }
}

/** A desk with its monitor; returns the monitor's screen mesh. */
function desk(g: THREE.Group, x: number, z: number, col: string): THREE.Mesh {
  const d = new THREE.Group();
  d.position.set(x, 0, z);
  d.add(rbox(1.9, 0.1, 0.9, 0.04, mat("#F4F1EA"), 0, 1.02, 0));
  [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]].forEach(([a, b]) => d.add(cyl(0.035, 0.035, 0.72, mat("#9AA4B6"), a!, 0.64, b!, 8)));
  d.add(rbox(1.1, 0.66, 0.06, 0.03, mat("#23273A"), 0, 1.55, -0.28));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.56), new THREE.MeshBasicMaterial({ color: col }));
  scr.position.set(0, 1.55, -0.245);
  d.add(scr);
  d.add(cyl(0.04, 0.04, 0.2, mat("#23273A"), 0, 1.15, -0.28, 8));
  d.add(rbox(0.5, 0.02, 0.18, 0.01, mat("#D9DDE8"), 0, 1.08, 0.1));
  d.add(cyl(0.07, 0.06, 0.14, mat("#ffffff"), 0.65, 1.14, 0.15, 12));
  const ch = mat("#3B4262");
  d.add(rbox(0.62, 0.1, 0.6, 0.05, ch, 0, 0.62, 0.75));
  d.add(rbox(0.62, 0.7, 0.1, 0.05, ch, 0, 1.02, 1.02));
  d.add(cyl(0.04, 0.04, 0.5, mat("#9AA4B6"), 0, 0.34, 0.75, 8));
  g.add(d);
  return scr;
}

/** The office's own sign: a dark plate with the name in light cyan. Painted again when the page's font arrives. */
function paintSign(sign: THREE.Mesh): void {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 140;
  const ctx = c.getContext("2d")!;
  rr(ctx, 4, 4, 632, 132, 36);
  ctx.fillStyle = "#171A2B";
  ctx.fill();
  ctx.font = `800 72px ${fontFace()}`;
  ctx.fillStyle = "#7CF3FF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  ctx.fillText(HOME_SIGN, 320, 78);
  const m = sign.material as THREE.MeshBasicMaterial;
  m.map?.dispose();
  m.map = canvasTexture(c);
  m.needsUpdate = true;
}

export function buildHome(p: HomePlan): { handle: HomeHandle; sign: THREE.Mesh; repaint: () => void } {
  const g = new THREE.Group();
  g.name = "home";
  const { x, z, w, d } = p;
  g.add(rbox(w, 0.36, d, 0.2, mat("#E9DCC8"), x, 0.18, z));
  for (let i = 0; i < Math.floor(w / 1.4); i++) g.add(box(0.03, 0.01, d - 0.4, mat("#D8C6AC"), x - w / 2 + 0.7 + i * 1.4, 0.37, z, false));
  g.add(rbox(w, 2.4, 0.24, 0.1, mat("#FFFFFF"), x, 1.5, z - d / 2 + 0.12));
  // the rug
  g.add(rbox(w * 0.62, 0.02, d * 0.5, 0.6, mat("#CFC3F7", { roughness: 0.95 }), x, 0.375, z + 0.6));
  g.add(rbox(w * 0.56, 0.022, d * 0.42, 0.5, mat("#B6A6F2", { roughness: 0.95 }), x, 0.378, z + 0.6));
  // the wall TV
  g.add(rbox(3.4, 1.9, 0.12, 0.05, mat("#1B1F33"), p.tv.x, p.tv.y, z - d / 2 + 0.3));
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.72), new THREE.MeshBasicMaterial({ color: HOME_COLOR }));
  tv.position.set(p.tv.x, p.tv.y, p.tv.z);
  g.add(tv);
  // floor lamps
  p.lamps.forEach((l) => {
    g.add(cyl(0.04, 0.05, 1.9, mat("#2A2F48"), l.x, 1.3, l.z, 8));
    g.add(cyl(0.22, 0.3, 0.36, new THREE.MeshStandardMaterial({ color: "#FFF1C2", emissive: "#FFD978", emissiveIntensity: 0.8, side: THREE.DoubleSide }), l.x, 2.3, l.z, 16));
  });
  // windows (the TV hangs in the middle one's place)
  p.windows.forEach((px) => g.add(rbox(3, 1.4, 0.06, 0.04, new THREE.MeshStandardMaterial({ color: "#A9D6FF", emissive: "#7FB8F0", emissiveIntensity: 0.35, roughness: 0.1 }), px, 1.6, z - d / 2 + 0.27)));
  // three desks with their monitors
  const screens: ScreenSlot[] = [{ mesh: tv, kind: "tv" }];
  p.desks.forEach((dk) => screens.push({ mesh: desk(g, dk.x, dk.z, HOME_COLOR), kind: "home" }));
  // the sofa and the coffee table
  const sofa = mat("#6C7BF5");
  const s = p.sofa;
  g.add(rbox(3.6, 0.5, 1.1, 0.2, sofa, s.x, 0.62, s.z));
  g.add(rbox(3.6, 0.8, 0.3, 0.14, sofa, s.x, 1, s.z + 0.5));
  g.add(rbox(0.3, 0.7, 1.1, 0.12, sofa, s.x - 1.7, 0.85, s.z));
  g.add(rbox(0.3, 0.7, 1.1, 0.12, sofa, s.x + 1.7, 0.85, s.z));
  g.add(rbox(1.6, 0.36, 0.9, 0.12, mat("#C79A6A"), p.table.x, 0.55, p.table.z));
  // the coffee bar and its machine
  g.add(rbox(2.6, 1.1, 0.8, 0.1, mat("#2F3550"), p.bar.x, 0.9, p.bar.z));
  g.add(cyl(0.18, 0.18, 0.4, mat("#D9584F"), p.anchors.steam.x, 1.65, p.bar.z, 16));
  p.plants.forEach((pl) => plant(g, pl.x, pl.z, pl.s));
  // the sign
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.3), new THREE.MeshBasicMaterial({ transparent: true }));
  sign.position.set(p.sign.x, p.sign.y, p.sign.z);
  g.add(sign);
  paintSign(sign);
  return { handle: { group: g, x, z, w, d, screens }, sign, repaint: () => paintSign(sign) };
}
