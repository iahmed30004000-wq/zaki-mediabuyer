/**
 * LANE W1-scene-env — the environment: the renderer set up as the mockup (ACES tone mapping, sRGB output, soft shadows; pixel ratio is the perf lane's), the hemisphere light and the sun (intensities × π), the sky, the ground, the streets under every row of rooms,
 * the trees (their leaf groups go in `ctx.sway`) and the lamps, and the label of each section. Reads `ctx.layout`, `ctx.opts.dark`. Draws with the shared helpers of `../draw`.
 * STUB from Phase 0. Owned path: this file.
 */
import type { WorldModule } from "../types";

export const envModule: WorldModule = { id: "env" };
