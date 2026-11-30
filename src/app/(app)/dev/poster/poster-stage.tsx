"use client";

import dynamic from "next/dynamic";
import { noEvents, type WorldSnapshot } from "@/core/world";

const World3D = dynamic(() => import("@/components/ui/world/world-3d").then((m) => m.World3D), { ssr: false });

/** Nobody in the office and no room on the map: the home office alone (the three desks, the rug, the TV and the lamps are the world's own furniture). */
const EMPTY: WorldSnapshot = { at: "2026-01-01T12:00:00.000Z", systems: [], desks: [], events: noEvents() };

/** The map box of the phone (380 px wide as the poster is taken: the stage is 364 px wide, 8 px from the edge, and the box goes 8 px out on each side). It is pinned over the page so nothing of the app shell is in the picture.. */
export function PosterStage() {
  return (
    <div style={{ position: "fixed", left: 8, top: 8, width: 364, zIndex: 100 }} data-poster-stage>
      <World3D initial={EMPTY} live={false} poster="none" />
    </div>
  );
}
