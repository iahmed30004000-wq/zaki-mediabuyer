/**
 * LANE P3-sheets-motion — the SHARED adapter (docs/lego/PARITY_LANES.md). Owned by the lane `P3-sheets-motion`; the lead owns `adapter.ts` (the barrel).
 *
 * `mapShared(input)` gives what the sheets, the pickers and the icon motion share across the three screens (`LegoShared`: data.js:12 `S` for the system pick list, app.js:160 `ICA`, app.js:118 `CHOPT`, app.js:121 `ST.logo`, app.js:17 `ST.cimg`).
 *
 * INPUT: `systems: WorldSystemView[]` (src/core/world.ts: `key`, `name`, `icon`, `logoUrl`), `actors: WorldDeskView[]` (`preset`, `avatarUrl`, `logoUrl`), `presets: ACTOR_PRESETS` (src/core/pieces.ts) and the character pictures under `/world/chars/*.webp` (`WORLD_IMAGE_RE`, src/core/world.ts).
 *
 * MAPPING PLAN
 *  - `ICA` is the mockup's own table (icon name → motion name: `cursor-click` → `click`, …); it is DATA of the mockup, copied once into src/lego/motion/ with the `axOf` / `fxH` helpers (app.js:162–163). The motion plays only when the REAL state says so (a running piece), never on a timer.
 *  - `CHOPT` ← the preset pictures the site serves (`/world/chars/*.webp`), in the mockup's order; `cimg[key]` ← `WorldDeskView.avatarUrl` when it is an upload / a preset the owner chose; `logo[key]` ← `logoUrl` of the desk or the system (an address of the site's storage, never a data URL).
 *  - `S` ← `systems` (`n` = name, `ic` = the Phosphor icon name, `ob` = {} here; the tasks adapter fills `ob`).
 *  - Missing = «—»: never 0, never a guess.
 */
import type { WorldDeskView, WorldSystemView } from "@/core/world";
import type { LegoShared } from "./types";

export interface SharedAdapterInput {
  systems: readonly WorldSystemView[];
  actors: readonly WorldDeskView[];
}

/** STUB (the lane fills it): nothing shared yet. */
export function mapShared(_input: SharedAdapterInput): LegoShared {
  return { S: {}, ICA: {}, CHOPT: [], logo: {}, cimg: {} };
}
