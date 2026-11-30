/**
 * LANE W2-gltf-characters — the bubble over a character's head (`w3Bubble`): the piece's icon while he works, amber while he waits, red «مسكّر!» at a shut door. Used by both character factories (the billboard lane imports `makeBubble` from here).
 * STUB from Phase 0.
 */
import * as THREE from "three";
import type { Pose } from "../types";

export interface Bubble {
  sprite: THREE.Sprite;
  /** set from the pose each frame; repaints only when what it shows changed */
  set(bubble: Pose["bubble"], iconSvg: (name: string) => string): void;
}

export function makeBubble(): Bubble {
  return { sprite: new THREE.Sprite(), set: () => undefined };
}
