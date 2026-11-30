/**
 * WORLD · Phase 0 — WHAT A ROOM IS DOING, in one place (pure), so the props, the screens, the cable and the sign all agree: `outage` while the snapshot lists an outage on the system, `fix` for `WORLD_FIX_SHOW_S` after a fix, `working` while a desk is on it
 * and not blocked, else `idle`. Every lane reads a room's phase from here; none re-derives it. Owned by Phase 0 only.
 */
import type { WorldSnapshot } from "./world";

export type RoomPhase = "idle" | "working" | "outage" | "fix";
/** How long the green «رجع شغّال» lasts after a fix. */
export const WORLD_FIX_SHOW_S = 8;

export interface RoomState {
  phase: RoomPhase;
  /** the desks working here now */
  workers: string[];
  /** the colour of the first worker's tone (the cable and the floor take it), or null */
  outageId: string | null;
}

export function roomPhase(world: WorldSnapshot, system: string, now: Date = new Date(world.at)): RoomState {
  const outage = world.events.outages.find((o) => o.system === system) ?? null;
  const workers = world.desks.filter((d) => d.at === system && !d.off && !d.blocked).map((d) => d.key);
  if (outage) return { phase: "outage", workers, outageId: outage.id };
  const fixed = world.events.fixes.some((f) => f.system === system && now.getTime() - Date.parse(f.at) <= WORLD_FIX_SHOW_S * 1000);
  if (fixed) return { phase: "fix", workers, outageId: null };
  return { phase: workers.length ? "working" : "idle", workers, outageId: null };
}
