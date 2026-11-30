/**
 * WORLD · Phase 0 — THE WORLD AS THE SITE SAYS IT (docs/lego/world-pack/LANES.md). The contract between the server lanes and the 3D / motion lanes: the rooms (the owner's systems), the desks (people and bots) with where each works now, and the events —
 * an outage (a real stuck or failed step on a system, or a link a run tried and found cut), a fix (Claude's handoff for that step completed), a data packet (a step finished). Everything here is read from the database; nothing is invented to animate.
 * Pure types and two tiny helpers. The layout is `world-map.ts`, the walking `world-walk.ts`.
 */
import { systemColor } from "./world-map";
import type { OfficeView } from "./office";

/** How often the page asks for the snapshot while the world is on screen and the tab is seen (an outage shows within 5 s; a hidden tab asks for nothing). */
export const WORLD_POLL_MS = 5000;
/** A fix, a packet and an outage's «since» are stated with `at` in ISO; the client plays an event once, by `id`, and never an older one than this. */
export const WORLD_EVENT_MAX_AGE_S = 30;

export interface WorldSystemView {
  key: string;
  name: string;
  /** a lucide icon name (the kit maps it) */
  icon: string;
  /** the room's colour */
  color: string;
  /** a logo the owner put on the room's sign (an address of the site's own storage) */
  logoUrl: string | null;
}

export interface WorldDeskView {
  key: string;
  name: string;
  kind: "agent" | "person" | "owner";
  /** 1…6, the colour the kit gives this desk */
  tone: number;
  /** a key of ACTOR_PRESETS, or null */
  preset: string | null;
  /** the character picture (a preset under /world/chars or an upload): when set the desk is a picture that walks, not a 3D model */
  avatarUrl: string | null;
  /** a logo shown next to the name tag */
  logoUrl: string | null;
  /** a woman or a girl (the 3D model and its clothes follow); from the desk's `look` */
  fem: boolean;
  /** switched off / not active: sits at a dim desk */
  off: boolean;
  /** the system (room) he is working on now: a key of `WorldView.systems`, or null = nothing, he is in the office */
  at: string | null;
  /** the door of that system is shut for him (his link is cut): he stops at the door */
  blocked: boolean;
  /** what he is doing, in the site's words (the bubble and the log) */
  line: string;
  /** the icon of the piece he is on (a lucide name), or null */
  icon: string | null;
}

/** A real outage on a system right now. `id` is stable for as long as it lasts. */
export interface WorldOutage {
  id: string;
  system: string;
  since: string;
  /** the desk that found the door shut, when one did */
  desk: string | null;
  /** in words: why (the step that is stuck or failed, or the link that is cut) */
  note: string | null;
}
/** The outage on a system ended because Claude's handoff for that step was completed. Played once, by `id`. */
export interface WorldFix {
  id: string;
  system: string;
  at: string;
  /** who fixed it (a desk key) */
  by: string;
}
/** A step on a system finished: a data packet flies from the room to the office. Played once, by `id`. */
export interface WorldPacket {
  id: string;
  system: string;
  at: string;
  /** the desk that did the step */
  by: string;
  /** the colour of the packet: the desk's, else the room's */
  color: string;
}
export interface WorldEvents {
  outages: WorldOutage[];
  fixes: WorldFix[];
  packets: WorldPacket[];
}
export const noEvents = (): WorldEvents => ({ outages: [], fixes: [], packets: [] });

/** What `GET /api/world` answers and the office page is first given: the whole truth of the world at one moment. */
export interface WorldSnapshot {
  at: string;
  systems: WorldSystemView[];
  desks: WorldDeskView[];
  events: WorldEvents;
}
/** The body of `GET /api/world`. Needs `work.view`. */
export interface WorldAnswer {
  ok: true;
  world: WorldSnapshot;
  /** the office the snapshot was drawn from (same moment): the office screen writes it into its own cache, so one request feeds the counters, the desk cards and the map */
  office?: OfficeView;
}

/** The rooms from the owner's systems (the colour is the site's own for the starter ones). */
export function worldSystems(rows: readonly { key: string; name: string; icon?: string | null; logoUrl?: string | null }[]): WorldSystemView[] {
  return rows.map((s) => ({ key: s.key, name: s.name, icon: s.icon || "Plug", color: systemColor(s.key), logoUrl: s.logoUrl ?? null }));
}

/** The view of the world that rides on the office (`OfficeView.world`): the same snapshot. */
export type WorldView = WorldSnapshot;

/** What `PATCH /api/world/appearance` takes (the lane W5-upload-api answers it): a picture for a desk, a logo for a desk or a room. `null` clears it. Needs `team.edit` (the owner). */
export interface WorldAppearanceInput {
  kind: "desk" | "system";
  key: string;
  /** desks only */
  avatarUrl?: string | null;
  logoUrl?: string | null;
}
/** What `POST /api/world/upload` (multipart, one part `file`: a PNG or WebP up to 1 MB — the client resizes to a PNG 512 px high; JPEG and the rest are refused) answers: the address of the site's own copy. */
export interface WorldUploadAnswer {
  ok: true;
  url: string;
}
/** An address the world may draw: one of the site's own presets or an upload (never an outside address). */
export const WORLD_IMAGE_RE = /^\/(?:world\/chars\/[a-z0-9_-]+\.webp|api\/world\/files\/[a-z0-9_-]+\.(?:png|webp))$/i;
export const isWorldImage = (u: unknown): u is string => typeof u === "string" && WORLD_IMAGE_RE.test(u);
