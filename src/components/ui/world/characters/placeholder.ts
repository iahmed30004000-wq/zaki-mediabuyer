/**
 * WORLD · PARITY P1 — THE PLACEHOLDER: what stands in a desk's spot until its own character (a 3D model, a picture) has arrived, so the office is never empty and never waits. A capsule body and a round head with two eyes, in the desk's own tone
 * (the bot's body colour, a person's shirt); the driver puts the name tag and the bubble on it like on any 3D rig, and swaps it for the real one the moment that is ready. If the real one never comes (a file missing, a bad connection) this is what stays.
 */
import * as THREE from "three";
import type { WorldDeskView } from "@/core/world";
import type { CharacterRig } from "../types";
import { FACE, characterLook } from "./gltf/look";

export function buildPlaceholder(desk: WorldDeskView): CharacterRig {
  const look = characterLook(desk);
  const col = look.isBot ? look.body : look.shirt;
  const H = look.height;
  const r = 0.34;
  const own: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    own.push(x);
    return x;
  };
  const body = track(new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }));
  const headMat = track(new THREE.MeshStandardMaterial({ color: look.isBot ? "#E6E9F2" : look.skin, roughness: 0.6 }));
  const faceMat = track(new THREE.MeshBasicMaterial({ color: FACE }));

  const g = new THREE.Group();
  const bodyH = H * 0.58;
  const torso = new THREE.Mesh(track(new THREE.CapsuleGeometry(r, bodyH - 2 * r, 4, 14)), body);
  torso.position.y = bodyH / 2;
  torso.castShadow = true;
  g.add(torso);
  const headR = H * 0.17;
  const headY = bodyH + headR * 0.55;
  const head = new THREE.Mesh(track(new THREE.SphereGeometry(headR, 18, 14)), headMat);
  head.position.y = headY;
  head.castShadow = true;
  g.add(head);
  const eyeGeo = track(new THREE.SphereGeometry(headR * 0.12, 8, 6));
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, faceMat);
    eye.position.set(sx * headR * 0.38, headY + headR * 0.08, headR * 0.9);
    g.add(eye);
  }
  const shadow = new THREE.Mesh(track(new THREE.CircleGeometry(0.46, 24)), track(new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.2, depthWrite: false })));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);

  const height = headY + headR;
  const hit = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.45, height, 8)), track(new THREE.MeshBasicMaterial({ visible: false })));
  hit.position.y = height / 2;
  g.add(hit);

  return {
    object: g,
    height,
    hit,
    update() {},
    dispose() {
      for (const x of own) x.dispose();
      g.removeFromParent();
    },
  };
}
