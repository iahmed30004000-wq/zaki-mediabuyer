/**
 * LANE W3-screens-canvas — the canvas screens (`w3Screen` / `scrDraw`): every `ScreenSlot` of every room and the office gets a canvas texture. Per room: `out` (red, flashing, «انقطع الاتصال») when `ctx.state.events.outages` has the system; `fix` (green tick,
 * «رجع شغّال») for 2 s after a new `fixes` event; `work` (fast scroll, the desk's colour, progress bar) when a desk is at the system now (`state.desks[].at`); else `idle` (slow scroll). The office screens are the bars and the line. Redraw about every 0.16 s.
 * STUB from Phase 0. Owned path: this file (and `./screens-draw.ts` if it needs one).
 */
import type { WorldModule } from "../types";

export const screensModule: WorldModule = { id: "screens" };
