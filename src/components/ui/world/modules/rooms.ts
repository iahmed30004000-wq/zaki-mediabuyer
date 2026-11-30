/**
 * LANE W1-scene-env — a room for every system: floor, walls, brand panel, the room's own desk with its monitor (a `ScreenSlot` of kind `desk`), a plant, the angled sign (name, and the logo or the icon: repaint when `state.systems[].logoUrl` changes), a hit box
 * (`userData.room`). Fills `ctx.rooms[key]` (the `RoomHandle`; `props` starts empty — the props lane fills it).
 * STUB from Phase 0. Owned path: this file.
 */
import type { WorldModule } from "../types";

export const roomsModule: WorldModule = { id: "rooms" };
