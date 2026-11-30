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
 *
 * DONE (P3-sheets-motion): `S` maps the site's rooms (`ob` = {} here); the Phosphor icon comes from `PHOSPHOR_OF` (the site keeps Lucide names; a name we do not know falls back to `plugs-connected`, a name that is already a sprite name stays);
 * `CHOPT` = the site's pictures `/world/chars/*.webp` in the mockup's order; `logo` / `cimg` only keep addresses of the site's own storage (`isWorldImage`, never a data URL), the desk's winning over a room's with the same key.
 */
import { isWorldImage, type WorldDeskView, type WorldSystemView } from "@/core/world";
import { CHAR_PRESETS } from "./sheets/char-presets";
import { ICA } from "./motion/ica";
import { ICON_NAMES } from "./sprite";
import type { LegoShared, SysMap } from "./types";

export interface SharedAdapterInput {
  systems: readonly WorldSystemView[];
  actors: readonly WorldDeskView[];
}

/** The site's Lucide icon names (the starter systems, src/core/pieces.ts `STARTER_SYSTEMS`) → the mockup's Phosphor sprite names (data.js:12 `S`, the same meaning). */
export const PHOSPHOR_OF: Readonly<Record<string, string>> = {
  ShoppingCart: "shopping-cart",
  LayoutGrid: "chats-circle",
  LayoutTemplate: "browser",
  MessagesSquare: "chat-teardrop-dots",
  Film: "film-reel",
  Gauge: "chart-line-up",
  Megaphone: "megaphone-simple",
  BookMarked: "books",
  Users: "users-four",
  Flag: "flag-banner",
  Instagram: "camera",
  Music2: "music-notes",
  Youtube: "play-circle",
  Twitter: "hash",
  Store: "storefront",
  MessageCircle: "chat-circle",
  Send: "paper-plane-right",
  Mail: "envelope-simple",
  Sheet: "table",
  HardDrive: "folders",
  Truck: "truck",
  Globe: "globe",
  ImagePlus: "image",
  AudioLines: "microphone",
  Clapperboard: "film-slate",
};
const FALLBACK_ICON = "plugs-connected";

/** The sprite name for a room's icon: a Lucide name we know, a name that is already in the sprite, else the plain plug. */
export function systemIcon(icon: string | null | undefined): string {
  const raw = (icon ?? "").trim();
  if (PHOSPHOR_OF[raw]) return PHOSPHOR_OF[raw]!;
  return ICON_NAMES.includes(raw) ? raw : FALLBACK_ICON;
}

/** The systems list `S` (data.js:12): `n` = the room's name, `ic` = its sprite icon, `ob` = {} (the tasks adapter fills the objects per service). A room with no name is left out (never a guessed one). */
export function mapSystems(systems: readonly WorldSystemView[]): SysMap {
  const S: SysMap = {};
  for (const s of systems) {
    const n = (s.name ?? "").trim();
    if (!s.key || !n) continue;
    S[s.key] = { n, ic: systemIcon(s.icon), ob: {} };
  }
  return S;
}

/** What the sheets, the pickers and the icon motion share (`LegoShared`): see the header for the mapping. */
export function mapShared(input: SharedAdapterInput): LegoShared {
  const logo: Record<string, string> = {};
  const cimg: Record<string, string> = {};
  for (const s of input.systems) if (s.key && isWorldImage(s.logoUrl)) logo[s.key] = s.logoUrl;
  for (const d of input.actors) {
    if (!d.key) continue;
    if (isWorldImage(d.logoUrl)) logo[d.key] = d.logoUrl;
    if (isWorldImage(d.avatarUrl)) cimg[d.key] = d.avatarUrl;
  }
  return { S: mapSystems(input.systems), ICA: { ...ICA }, CHOPT: CHAR_PRESETS.map((p) => p.url), logo, cimg };
}
