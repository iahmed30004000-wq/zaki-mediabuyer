/**
 * LANE W3-outage-fix-server — reads the rows `deriveWorldEvents` needs (recent runs with their node states, open and just-closed handoffs, the reach table, the jobs' graphs for the system of each node) and returns the events of the world now. At most a handful of queries.
 * STUB from Phase 0: no events. Owned paths: this file, `src/core/world-events.ts`, `tests/world-events.test.ts`.
 */
import { noEvents, type WorldEvents } from "@/core/world";

export async function loadWorldEvents(_now = new Date()): Promise<WorldEvents> {
  void _now;
  return noEvents();
}
