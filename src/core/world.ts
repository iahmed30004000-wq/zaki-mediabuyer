/**
 * LEGO · W1/W3 — THE WORLD AS THE SITE SAYS IT: the rooms (the owner's systems) and, with W3, what is happening in them. The 3D scene (`src/components/ui/world`) draws this and nothing else; the layout and the walking are `world-map.ts` and
 * `world-walk.ts`.
 */
import { systemColor } from "./world-map";

export interface WorldSystemView {
  key: string;
  name: string;
  /** a lucide icon name (the kit maps it) */
  icon: string;
  /** the room's colour */
  color: string;
  /** a logo the owner put on the room's sign (an address of the site's own storage) */
  logoUrl: string | null;
}

export interface WorldView {
  systems: WorldSystemView[];
}

export function worldSystems(rows: readonly { key: string; name: string; icon?: string | null; logoUrl?: string | null }[]): WorldSystemView[] {
  return rows.map((s) => ({ key: s.key, name: s.name, icon: s.icon || "Plug", color: systemColor(s.key), logoUrl: s.logoUrl ?? null }));
}
