/**
 * LANE W2-billboard-chars — keeping one sprite alive and repainting its picture: the name tag and the bubble paint a new pill with `textSprite`, then move its texture and size into the sprite that is already in the scene (so the host's reference never changes).
 */
import * as THREE from "three";

export function newPillSprite(): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: true, transparent: true }));
  s.renderOrder = 5;
  return s;
}

/** Takes the texture and size of a freshly painted sprite `from` into `into` (`mul` shrinks or grows it), and frees the old texture. */
export function adoptSprite(into: THREE.Sprite, from: THREE.Sprite, mul = 1): void {
  const old = into.material.map;
  into.material.map = from.material.map;
  into.material.needsUpdate = true;
  if (old && old !== from.material.map) old.dispose();
  into.scale.set(from.scale.x * mul, from.scale.y * mul, 1);
  from.material.map = null;
  from.material.dispose();
}

export function disposeSprite(s: THREE.Sprite): void {
  s.material.map?.dispose();
  s.material.dispose();
  s.removeFromParent();
}
