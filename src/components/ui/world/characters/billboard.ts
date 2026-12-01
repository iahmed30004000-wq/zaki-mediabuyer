/**
 * LANE W2-billboard-chars — the picture characters (`w3Bill` + `w3BillStep` of the mockup): a desk with an `avatarUrl` is a sprite that walks, waddles, floats if it is round, and shakes red when blocked, with a shadow of its own.
 * The defaults: muse → muse.webp, claude → claude.webp, grok → grok.webp (a desk of those presets with no avatarUrl is given `ctx.assets.chars[preset]`). If the picture does not load, the desk is drawn by the 3D factory instead.
 * The pure parts (the waddle, the float, the shake, the round test, the bubble's words) are in `./billboard/logic`; the name tag in `./nametag`; the bubble in `./bubble`.
 */
import { CircleGeometry, CylinderGeometry, Group, Material, Mesh, MeshBasicMaterial, SRGBColorSpace, Sprite, SpriteMaterial, Texture, TextureLoader } from "three";
import type { WorldDeskView } from "@/core/world";
import { DEFAULT_AVATAR_PRESETS } from "../assets";
import { LOAD_TIMEOUT_MS } from "../loading";
import type { CharacterFactory, CharacterRig, Pose, WorldContext } from "../types";
import { billStep, billboardSize, nameTagKey, resolveAvatar, wantsBillboard } from "./billboard/logic";
import { makeBubble } from "./bubble";
import { gltfFactory } from "./gltf";
import { makeNameTag } from "./nametag";

/** The picture as a texture (sRGB), or null when it cannot be loaded. */
function loadTexture(url: string): Promise<Texture | null> {
  return new Promise((res) => {
    // a picture that never answers must not keep the desk waiting for ever: after the timeout he is drawn without it
    let over = false;
    const timer = setTimeout(() => {
      over = true;
      res(null);
    }, LOAD_TIMEOUT_MS);
    const loader = new TextureLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(
      url,
      (t) => {
        clearTimeout(timer);
        if (over) {
          t.dispose();
          return;
        }
        t.colorSpace = SRGBColorSpace;
        res(t);
      },
      undefined,
      () => {
        clearTimeout(timer);
        res(null);
      },
    );
  });
}

/** The name tag sits a little above the picture's top, the bubble above the tag (never over it). */
const TAG_GAP = 0.3;
const BUBBLE_MIN_Y = 2.6;
const BUBBLE_ABOVE_TAG = 0.6;
const BUBBLE_SCALE = 0.8;

async function buildBillboard(desk: WorldDeskView, ctx: WorldContext): Promise<CharacterRig | null> {
  const url = resolveAvatar(desk, ctx.assets.chars, DEFAULT_AVATAR_PRESETS);
  const tex = url ? await loadTexture(url) : null;
  const img = tex?.image as { width?: number; height?: number } | undefined;
  if (!tex || !img) {
    tex?.dispose();
    // the picture is gone or the address is wrong: he is still drawn (as a 3D model), never missing
    return gltfFactory.build(desk, ctx);
  }
  const { asp, H, lift, round } = billboardSize(img.width ?? 0, img.height ?? 0);

  const g = new Group();
  const sp = new Sprite(new SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
  sp.center.set(0.5, 0);
  sp.scale.set(H * asp, H, 1);
  sp.position.y = lift;
  g.add(sp);

  const shadow = new Mesh(new CircleGeometry(0.42, 24), new MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.2, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  g.add(shadow);

  const height = lift + H;
  const tagY = height + TAG_GAP;
  const tag = await makeNameTag(desk);
  tag.sprite.position.y = tagY;
  g.add(tag.sprite);

  const bubble = makeBubble(BUBBLE_SCALE);
  bubble.sprite.position.y = Math.max(BUBBLE_MIN_Y, tagY + BUBBLE_ABOVE_TAG);
  g.add(bubble.sprite);

  // the hit area: a tall invisible cylinder around the picture (the tap opens the desk)
  const r = Math.min(0.8, Math.max(0.36, H * asp * 0.4));
  const hit = new Mesh(new CylinderGeometry(r, r, height, 8), new MeshBasicMaterial({ visible: false }));
  hit.position.y = height / 2;
  g.add(hit);

  let tagKey = nameTagKey(desk);
  let disposed = false;

  return {
    object: g,
    height,
    hit,
    labelled: true,
    update(pose: Pose) {
      if (disposed) return;
      const s = billStep({ t: pose.t, phase: pose.phase, working: pose.desk.at !== null, round, H, lift, reduced: ctx.opts.reducedMotion });
      sp.position.y = s.y;
      sp.material.rotation = s.tilt;
      sp.scale.set(H * asp * (2 - s.sy), H * s.sy, 1);
      sp.material.color.set(s.tint);
      const k = nameTagKey(pose.desk);
      if (k !== tagKey) {
        tagKey = k;
        void tag.refresh(pose.desk);
      }
      bubble.set(pose.bubble, ctx.opts.iconSvg);
    },
    dispose() {
      disposed = true;
      tag.dispose?.();
      bubble.dispose?.();
      tex.dispose();
      sp.material.dispose();
      shadow.geometry.dispose();
      (shadow.material as Material).dispose();
      hit.geometry.dispose();
      (hit.material as Material).dispose();
      g.removeFromParent();
    },
  };
}

export const billboardFactory: CharacterFactory = {
  id: "billboard",
  accepts: (desk) => wantsBillboard(desk, DEFAULT_AVATAR_PRESETS),
  build: buildBillboard,
};
