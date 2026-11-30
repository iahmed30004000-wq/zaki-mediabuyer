/**
 * LANE W2-gltf-characters — the name tag over a character: his name on a white pill, with the desk's logo in it when one is set. Used by both character factories (the billboard lane imports `makeNameTag` from here).
 * STUB from Phase 0.
 */
import * as THREE from "three";
import type { WorldDeskView } from "@/core/world";

export interface NameTag {
  sprite: THREE.Sprite;
  /** repaint when the name or the logo changed */
  refresh(desk: WorldDeskView): Promise<void>;
}

export async function makeNameTag(_desk: WorldDeskView): Promise<NameTag> {
  void _desk;
  const sprite = new THREE.Sprite();
  return { sprite, refresh: async () => undefined };
}
