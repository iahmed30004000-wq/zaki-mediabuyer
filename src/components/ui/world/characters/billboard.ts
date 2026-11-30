/**
 * LANE W2-billboard-chars — the picture characters (`w3Bill` + `w3BillStep` of the mockup): a desk with an `avatarUrl` is a sprite that walks, waddles, floats if it is round, and shakes red when blocked. The defaults: muse → muse.webp, claude → claude.webp,
 * grok → grok.webp (a desk of those presets with no avatarUrl is given `ctx.assets.chars[preset]`). Imports `makeNameTag` / `makeBubble` from `./nametag` and `./bubble`.
 * STUB from Phase 0: replace the body of `billboardFactory`. Owned path: this file.
 */
import type { CharacterFactory } from "../types";

export const billboardFactory: CharacterFactory = {
  id: "billboard",
  accepts: () => false,
  build: async () => null,
};
