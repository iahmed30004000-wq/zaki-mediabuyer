/**
 * LANE W2-gltf-characters — the 3D people and bots (Quaternius Ultimate Animated Characters for people, RobotExpressive for bots): the mockup's `w3Model`. A desk with no picture of its own is drawn here: recoloured by role and skin, Ahmad as `Casual2_Male`
 * (dark grey t-shirt, black hair and beard, dark pants), the clips walk · idle · work · yes · fail cross-faded from the pose the driver passes. No «Worker» models. Models come from `ctx.assets.models` (else `/world/models/<Name>.glb`), loaded once per host.
 * The name tag and the bubble are attached by the driver, not here. The pure half (model, colours, clip choice) is `gltf/look.ts`.
 */
import type { CharacterFactory } from "../types";
import { acquireModel, releaseModel, warmModels } from "./gltf/load";
import { characterLook, hsh } from "./gltf/look";
import { buildRig } from "./gltf/rig";
import { timed } from "../pace";

export const gltfFactory: CharacterFactory = {
  id: "gltf",
  accepts: (desk) => !desk.avatarUrl,
  warm: (desk, ctx) => warmModels(ctx, [characterLook(desk).model]),
  build: async (desk, ctx) => {
    const look = characterLook(desk);
    const model = await acquireModel(ctx, look.model);
    if (!model) return null;
    return timed(() => buildRig(model, look, { reducedMotion: ctx.opts.reducedMotion, seed: hsh(desk.key), onDispose: () => releaseModel(ctx, model) }));
  },
};
