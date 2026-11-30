/**
 * WORLD · Phase 0 — THE BRAND PANEL OF A ROOM goes dark while its link is cut and comes back with it (the mockup drops it to 0.02). Read from `roomPhase` only; eased, never a timer. Owned by Phase 0 only.
 */
import { roomPhase } from "@/core/world-state";
import type { WorldModule } from "../types";

const ON = 0.15;
const OFF = 0.02;

export const outageLookModule: WorldModule = {
  id: "outage-look",
  update(ctx, dt) {
    for (const r of Object.values(ctx.rooms)) {
      const want = roomPhase(ctx.state, r.key).phase === "outage" ? OFF : ON;
      const m = r.brandMat;
      m.emissiveIntensity += (want - m.emissiveIntensity) * Math.min(1, ctx.opts.reducedMotion ? 1 : dt * 4);
    }
  },
};
