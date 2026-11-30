/**
 * LANE W2-billboard-chars — the bubble over a character's head (`w3Bubble` of the mockup): the piece's icon while he works, amber while he waits, red «مسكّر!» at a shut door. Used by both character factories (the 3D one imports `makeBubble` from here).
 * The sprite stays the same object; `set` is called every frame with the pose's bubble and repaints only when what it shows changed.
 */
import * as THREE from "three";
import { svgImage, textSprite } from "../draw";
import type { Pose } from "../types";
import { bubbleSpec, tintSvg } from "./billboard/logic";
import { adoptSprite, disposeSprite, newPillSprite } from "./billboard/sprite";

export interface Bubble {
  sprite: THREE.Sprite;
  /** set from the pose each frame; repaints only when what it shows changed */
  set(bubble: Pose["bubble"], iconSvg: (name: string) => string): void;
  /** frees the texture (optional for callers: the host frees what is in the scene when it ends) */
  dispose?(): void;
}

const icons = new Map<string, Promise<HTMLImageElement | null>>();
const iconImage = (name: string, color: string, iconSvg: (n: string) => string): Promise<HTMLImageElement | null> => {
  const k = `${name}|${color}`;
  let p = icons.get(k);
  if (!p) {
    p = svgImage(tintSvg(iconSvg(name), color));
    icons.set(k, p);
  }
  return p;
};

/** `scale` grows or shrinks the bubble (the mockup draws it at 0.8 over a 3D model). The caller puts the sprite where it wants it. */
export function makeBubble(scale = 1): Bubble {
  const sprite = newPillSprite();
  sprite.visible = false;
  let key = "";
  let token = 0;
  let gone = false;
  return {
    sprite,
    set(bubble, iconSvg) {
      const spec = bubbleSpec(bubble);
      const k = spec?.key ?? "";
      if (k === key) return;
      key = k;
      const mine = ++token;
      if (!spec) {
        sprite.visible = false;
        return;
      }
      const paint = (im: HTMLImageElement | null) => {
        if (gone || mine !== token) return;
        adoptSprite(sprite, textSprite(spec.text, { fs: 42, h: 0.78, bg: spec.bg, fg: spec.fg, icon: im }), scale);
        sprite.visible = true;
      };
      if (spec.icon) {
        sprite.visible = false;
        void iconImage(spec.icon, spec.iconColor, iconSvg).then(paint);
      } else paint(null);
    },
    dispose() {
      gone = true;
      disposeSprite(sprite);
    },
  };
}
