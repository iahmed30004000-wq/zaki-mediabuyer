/**
 * LANE W2-billboard-chars — the name tag over a character: his name on a white pill (`w3Tag` of the mockup), with the desk's logo in it when one is set. Used by both character factories (the 3D one imports `makeNameTag` from here). The sprite stays the same object;
 * `refresh` repaints its picture when the name or the logo changed.
 */
import * as THREE from "three";
import type { WorldDeskView } from "@/core/world";
import { loadImage, textSprite } from "../draw";
import { nameTagKey } from "./billboard/logic";
import { adoptSprite, disposeSprite, newPillSprite } from "./billboard/sprite";

export interface NameTag {
  sprite: THREE.Sprite;
  /** repaint when the name or the logo changed */
  refresh(desk: WorldDeskView): Promise<void>;
  /** frees the texture (optional for callers: the host frees what is in the scene when it ends) */
  dispose?(): void;
}

export async function makeNameTag(desk: WorldDeskView): Promise<NameTag> {
  const sprite = newPillSprite();
  let key = "";
  let token = 0;
  let gone = false;
  const paint = async (d: WorldDeskView): Promise<void> => {
    const k = nameTagKey(d);
    if (k === key) return;
    const mine = ++token;
    const logo = d.logoUrl ? await loadImage(d.logoUrl) : null;
    if (gone || mine !== token) return;
    const fresh = textSprite(d.name, { fs: 40, h: 0.5, bg: "rgba(255,255,255,.94)", icon: logo });
    adoptSprite(sprite, fresh);
    key = k;
  };
  await paint(desk);
  return {
    sprite,
    refresh: paint,
    dispose() {
      gone = true;
      disposeSprite(sprite);
    },
  };
}
