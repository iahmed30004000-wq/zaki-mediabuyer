/**
 * LANE W2-gltf-characters — the 3D people and bots (Quaternius Ultimate Animated Characters for people, RobotExpressive for bots): `w3Model` of the mockup — recolouring by role and skin, Ahmad as `Casual2_Male` (dark grey t-shirt, black hair, dark pants), the clips
 * walk · idle · work · yes · fail with cross-fades. No «Worker» models. Reads `ctx.assets.models`.
 * STUB from Phase 0: replace the body of `gltfFactory`. Owned paths: this file, `characters/nametag.ts`, `characters/bubble.ts`.
 */
import type { CharacterFactory } from "../types";

export const gltfFactory: CharacterFactory = {
  id: "gltf",
  accepts: () => true,
  build: async () => null,
};
