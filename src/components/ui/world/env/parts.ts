/**
 * LANE W1-scene-env — the small parts of the scene (the mockup's `w3Tree` · `w3Lamp` · `w3Plant` · `w3Desk`) built from the helpers of `../draw`. Each returns what it made so the caller adds it to a group or the scene.
 */
import * as THREE from "three";
import { cyl, mat, rbox, sph } from "../draw";

/** A tree: a trunk and a group of leaf balls (the group is what sways). */
export function tree(x: number, z: number, s: number): { trunk: THREE.Mesh; leaves: THREE.Group } {
  const trunk = cyl(0.12 * s, 0.16 * s, 0.9 * s, mat("#8B5E3C"), x, 0.45 * s, z, 8);
  const lf = mat("#4CB874", { roughness: 0.85 });
  const leaves = new THREE.Group();
  leaves.position.set(x, 0.9 * s, z);
  const balls: [number, number, number, number][] = [[0, 1.3, 0, 0.7], [0.25, 1.1, 0.15, 0.5], [-0.25, 1.15, -0.1, 0.5]];
  for (const [a, b, c, r] of balls) leaves.add(sph(r * s, lf, a * s, b * s - 0.9 * s, c * s, 14, 10));
  return { trunk, leaves };
}

/** A street lamp: a pole and a glowing bulb. */
export function lamp(x: number, z: number): THREE.Mesh[] {
  return [
    cyl(0.05, 0.07, 2.2, mat("#3B4262"), x, 1.1, z, 8),
    sph(0.2, new THREE.MeshStandardMaterial({ color: "#FFF1C2", emissive: "#FFE08A", emissiveIntensity: 0.9 }), x, 2.3, z, 12, 10),
  ];
}

/** A pot with a plant (leaf blobs round a centre). */
export function plant(g: THREE.Group, x: number, z: number, s = 1): void {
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

/** A desk with its chair and a monitor; returns the monitor's screen mesh (a plain colour until the screens module paints it). */
export function desk(g: THREE.Group, x: number, z: number, col: string, rotY = 0): THREE.Mesh {
  const d = new THREE.Group();
  d.position.set(x, 0, z);
  d.rotation.y = rotY;
  d.add(rbox(1.9, 0.1, 0.9, 0.04, mat("#F4F1EA"), 0, 1.02, 0));
  for (const [a, b] of [[-0.85, -0.35], [0.85, -0.35], [-0.85, 0.35], [0.85, 0.35]] as const) d.add(cyl(0.035, 0.035, 0.72, mat("#9AA4B6"), a, 0.64, b, 8));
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
