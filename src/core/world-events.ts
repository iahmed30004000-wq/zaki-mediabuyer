/**
 * LANE W3-outage-fix-server — THE EVENTS OF THE WORLD, derived from the database (pure): an OUTAGE is a real stuck or failed step of a run on a system (a node failed / timed out / waiting on an open handoff of kind node_failed · timeout · needs_input · missing_connection), or
 * a link whose reach is `cut` that a run tried to use (a node failed by the reach guard, D98); a FIX is the completion of Claude's handoff for that step (the handoff `done`, `doneBy` claude, within `WORLD_EVENT_MAX_AGE_S`); a PACKET is a step finished (node `done`) on a system
 * within that age. Every event has a stable `id` (so the client plays it once) and an `at`. Nothing is invented: no run, no event.
 * STUB from Phase 0: `deriveWorldEvents` returns no events. Owned paths: this file, `src/server/world.ts`, `tests/world-events.test.ts`.
 */
import { noEvents, type WorldEvents } from "./world";

/** What the derivation reads (the server lane decides the exact rows; keep it plain so the test needs no database). */
export interface WorldEventInput {
  now: Date;
  [more: string]: unknown;
}

export function deriveWorldEvents(_input: WorldEventInput): WorldEvents {
  void _input;
  return noEvents();
}
