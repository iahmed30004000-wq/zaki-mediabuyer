"use client";

import dynamic from "next/dynamic";
import { useOffice } from "@/components/tasks/office";
import { useWorld } from "@/components/ui/world/use-world";
import type { InboxItem } from "@/core/inbox";
import type { OfficeView } from "@/core/office";
import { noEvents, type WorldSnapshot } from "@/core/world";
import { LegoOfficeScreen } from "@/lego/office";
import type { LegoGoals } from "@/lego/types";

/** The 3D world is loaded only in the browser (three.js is not part of the page until it is on it). */
const World3D = dynamic(() => import("@/components/ui/world/world-3d").then((m) => m.World3D), { ssr: false, loading: () => <p className="note">عم نجهّز المكتب…</p> });

/** A snapshot with nothing in it: what the screen reads when the site could not draw the world. */
const emptyWorld = (at: string): WorldSnapshot => ({ at, systems: [], desks: [], events: noEvents() });

/**
 * The live part of the office page: it keeps the office and the world snapshot (`useWorld`, every 5 s, nothing while the tab is hidden; its answer carries the office, so the counters, the desk cards and the map move together) fresh, and hands them to the
 * mockup's screen together with the site's own 3D map (`World3D`) — the screen in src/lego never imports the site's components, so the map comes in through `renderMap`.
 */
export function OfficeLive({ initial, world, items, decisionCount, goals, canEdit }: { initial: OfficeView; world: WorldSnapshot | null; items: InboxItem[]; decisionCount: number; goals: LegoGoals; canEdit: boolean }) {
  // with the world on the page its poll (which carries the office) feeds the office too: ONE request every 5 s; without a world the office asks by itself every 5 s
  const { data: view = initial, isError } = useOffice(initial, true, !!world);
  const liveWorld = useWorld(world ?? emptyWorld(initial.at), !!world);
  return (
    <LegoOfficeScreen
      view={view}
      world={world ? liveWorld : null}
      isError={isError}
      items={items}
      decisionCount={decisionCount}
      goals={goals}
      canEdit={canEdit}
      renderMap={(h) => (world ? <World3D initial={world} {...(h.onRoom ? { onRoom: h.onRoom } : {})} onDesk={h.onDesk} /> : null)}
    />
  );
}
