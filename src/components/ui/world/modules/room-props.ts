/**
 * LANE W3-room-props — what stands in a room (the static geometry of `w3RoomFx`): the server rack with its twelve LEDs, the desk lamp, three standing workstations (monitors are `ScreenSlot`s of kind `station`), the power panel, the pole.
 * Pushes the slots into `ctx.rooms[k].screens` and fills `ctx.rooms[k].props` (leds, bulb, panelLed, panel, pole). Never colours them: the power lane does, from the state.
 * STUB from Phase 0. Owned path: this file.
 */
import type { WorldModule } from "../types";

export const roomPropsModule: WorldModule = { id: "room-props" };
