/**
 * LANE W3-power-pulses — the electricity and the look of an outage or a fix: the cable from the pole to the panel with moving pulses (faster and in the desk's colour while somebody works there), the overhead lines between the poles of a row, the floor light and the
 * brand panel, the LEDs, the lamp and the panel LED. An outage (`state.events.outages`) turns the floor red and flickering, the LEDs and the cable red, shows the sprite `⚡ انقطعت الوصلة` over the room and sparks at the panel; a fix (new `fixes` id) shows the green ring and
 * `✓ رجعت الوصلة` for 2.4 s. Reads `ctx.rooms[k].props` (the props lane's).
 * STUB from Phase 0. Owned path: this file.
 */
import type { WorldModule } from "../types";

export const powerModule: WorldModule = { id: "power" };
