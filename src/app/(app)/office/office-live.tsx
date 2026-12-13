"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { useOffice } from "@/components/tasks/office";
import type { PosterVariant } from "@/components/ui/world/poster";
import { useWorld } from "@/components/ui/world/use-world";
import { warmWorld } from "@/components/ui/world/warm";
import { PosterVariantContext } from "@/components/ui/world/world-poster";
import { World3D } from "@/components/ui/world/world-3d";
import type { EngineRef } from "@/components/ui/world/island";
import type { InboxItem } from "@/core/inbox";
import type { OfficeView } from "@/core/office";
import { noEvents, type WorldSnapshot } from "@/core/world";
import { LegoOfficeScreen } from "@/lego/office";
import type { LegoGoals } from "@/lego/types";

/** Rendered on the server (T2c): Next writes the map's scripts into the document's head as preload links, so the browser asks for them with the first bytes of the page. It draws nothing. Used when the standalone engine file is not there (a development server, a build without it): with it, `EnginePreload` does the same job for that file. */
const EngineHint = dynamic(() => import("@/components/ui/world/engine-hint"), { ssr: true });

// the map's files come down while the page is starting, not after (src/components/ui/world/warm.ts)
warmWorld();

/** A snapshot with nothing in it: what the screen reads when the site could not draw the world. */
const emptyWorld = (at: string): WorldSnapshot => ({ at, systems: [], desks: [], events: noEvents() });

/**
 * The live part of the office page: it keeps the office and the world snapshot (`useWorld`, every 5 s, nothing while the tab is hidden; its answer carries the office, so the counters, the desk cards and the map move together) fresh, and hands them to the
 * mockup's screen together with the site's own 3D map (`World3D`) — the screen in src/lego never imports the site's components, so the map comes in through `renderMap`.
 */
export function OfficeLive({ top = null, initial, world, items, decisionCount, goals, canEdit, poster = "light", engine = null }: { initial: OfficeView; world: WorldSnapshot | null; items: InboxItem[]; decisionCount: number; goals: LegoGoals; canEdit: boolean; /** step 8: the home's sections (server-drawn), shown under the counters */ top?: ReactNode; poster?: PosterVariant; engine?: EngineRef | null }) {
  // with the world on the page its poll (which carries the office) feeds the office too: ONE request every 5 s; without a world the office asks by itself every 5 s
  const { data: view = initial, isError } = useOffice(initial, true, !!world);
  const liveWorld = useWorld(world ?? emptyWorld(initial.at), !!world);
  return (
    <PosterVariantContext.Provider value={poster}>
      {world && !engine ? <EngineHint /> : null}
      <LegoOfficeScreen
        view={view}
        world={world ? liveWorld : null}
        isError={isError}
        items={items}
        decisionCount={decisionCount}
        goals={goals}
        canEdit={canEdit}
        top={top}
        renderMap={(h) => (world ? <World3D initial={world} poster={poster} engine={engine} {...(h.onRoom ? { onRoom: h.onRoom } : {})} onDesk={h.onDesk} /> : null)}
      />
    </PosterVariantContext.Provider>
  );
}
