/**
 * LANE W3-packets-steam — the small living things: a data packet flies from a room to the office (an arc) once for each new `state.events.packets` id (never for one older than `WORLD_EVENT_MAX_AGE_S`), the steam over the coffee (`ctx.anchors.steam`), and the swaying trees
 * (`ctx.sway`) — none of it when `ctx.opts.reducedMotion`.
 * STUB from Phase 0. Owned path: this file.
 */
import type { WorldModule } from "../types";

export const packetsSteamModule: WorldModule = { id: "packets-steam" };
