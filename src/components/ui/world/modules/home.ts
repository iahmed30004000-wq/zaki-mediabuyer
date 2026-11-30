/**
 * LANE W1-home-room — the office («ذكي · المكتب»): floor, rug, wall with windows, the TV on the wall (a `ScreenSlot` of kind `tv`), three desks with monitors (kind `home`), floor lamps, the sofa and coffee table, the coffee bar, plants, the sign.
 * Fills `ctx.home` and `ctx.anchors.home` (its centre), `ctx.anchors.steam` (above the coffee machine) and `ctx.anchors.door` (the lane in front of the office's door, where the walkers go out). The plan is pure (`../home/layout.ts`).
 */
import * as THREE from "three";
import { buildHome } from "../home/build";
import { homePlan } from "../home/layout";
import type { WorldModule } from "../types";

export const homeModule: WorldModule = {
  id: "home",
  init(ctx) {
    const plan = homePlan(ctx.layout);
    const { handle, repaint } = buildHome(plan);
    ctx.scene.add(handle.group);
    ctx.home = handle;
    for (const [k, v] of Object.entries(plan.anchors)) ctx.anchors[k] = new THREE.Vector3(v.x, v.y, v.z);
    // the sign is painted with the page's font: paint it again once the font is there
    if (typeof document !== "undefined") void document.fonts?.ready.then(() => ctx.home === handle && repaint());
  },
  dispose(ctx) {
    ctx.home?.group.removeFromParent();
    ctx.home = null;
    for (const k of ["home", "steam", "door"]) delete ctx.anchors[k];
  },
};
