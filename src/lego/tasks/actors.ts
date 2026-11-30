/**
 * LANE P3-tasks — the actors of the tasks screens in the mockup's shape (data.js:41 `A0`, :76 `LK0`): who carries a piece out, and what each of them reaches.
 * `A` comes from the team directory plus the two actors the site always has — «الموقع» (`site`) and the owner (`owner`, the crown: approvals are his). `L` comes from what each agent reported about each system (`ActorReach`).
 * (The office lane has its own, richer version; until the lead exports a shared one, this lane keeps this minimal copy — see the header of src/lego/adapter-tasks.ts.) Pure.
 */
import type { DirEntry } from "@/core/directory";
import type { DoerActor, DoerCtx } from "@/core/doer";
import { SITE_KEY } from "@/core/job-draft";
import { isWorldImage } from "@/core/world";
import type { OfficeReach } from "@/core/office";
import type { Actor, ActorMap, LinkMap, LinkState } from "../types";

/** The mockup's desk colours, by the tone (1…6) a key always gets. */
const PALETTE = ["#35C9A8", "#7AA7FF", "#F58FB9", "#7FDB9A", "#B79BFF", "#FFB38A"] as const;
export const SITE_COLOR = "#8A9BBD";
export const OWNER_COLOR = "#FFC533";
const CLAUDE_COLOR = "#FF9A52";
const OFF_COLOR = "#9AA1B8";

/** A tone (1…6) from a key: the same key is always the same colour. */
const toneOf = (key: string): number => ([...key].reduce((n, c) => n + c.charCodeAt(0), 0) % 6) + 1;

export const colorOf = (key: string): string => (key === "claude" ? CLAUDE_COLOR : PALETTE[toneOf(key) - 1]!);

/** The owner's actor key in this lane (an approval piece is always his). */
export const OWNER_KEY = "owner";

export function buildActors(entries: readonly DirEntry[], names: Readonly<Record<string, string>> = {}): ActorMap {
  const A: ActorMap = {
    [SITE_KEY]: { n: names[SITE_KEY] ?? "الموقع", k: "bot", c: SITE_COLOR, r: "بينفّذ القطع الآلية لحاله" },
    [OWNER_KEY]: { n: "المالك", k: "person", c: OWNER_COLOR, boss: 1, r: "القرار والموافقات" },
  };
  for (const e of entries) {
    if (e.key === SITE_KEY || e.key === OWNER_KEY) continue;
    const a: Actor = { n: e.name || names[e.key] || e.key, k: e.kind === "agent" ? "bot" : "person", c: e.active ? colorOf(e.key) : OFF_COLOR };
    if (e.kind === "agent") a.ai = 1;
    if (!e.active) a.off = "موقوف";
    // the picture the owner gave this desk (a preset or his upload): the tasks screens draw it like the office does
    if (isWorldImage(e.avatarUrl)) a.img = e.avatarUrl;
    A[e.key] = a;
  }
  return A;
}

/** An actor the screens meet that the directory does not list (a doer named on a piece, an assignee who was removed): drawn with the name the site knows, else the key. */
export function ensureActor(A: ActorMap, key: string, names: Readonly<Record<string, string>>, kind: "bot" | "person" = "bot"): void {
  if (A[key]) return;
  A[key] = { n: names[key] ?? key, k: kind, c: colorOf(key) };
}

const STATE: Record<string, LinkState> = { ok: "ok", limited: "warn", cut: "bad" };

export function buildLinks(reach: readonly Pick<OfficeReach, "actorKey" | "system" | "state" | "note">[]): LinkMap {
  const L: LinkMap = {};
  for (const r of reach) {
    const st = STATE[r.state];
    if (!st) continue;
    (L[r.actorKey] ??= {})[r.system] = r.note ? [st, "", r.note] : [st, ""];
  }
  return L;
}

/** The ctx `bestActor` (src/core/doer.ts) needs: who is on the team, in what order, and what each one reported. */
export function doerCtxOf(entries: readonly DirEntry[], reach: readonly Pick<OfficeReach, "actorKey" | "system" | "state">[], actors?: readonly DoerActor[]): DoerCtx {
  return {
    actors: actors ?? entries.map((e) => ({ key: e.key, kind: e.kind, active: e.active, thinks: e.kind === "agent" && e.key !== SITE_KEY, deskOrder: null })),
    reach: reach.map((r) => ({ actorKey: r.actorKey, system: r.system, state: r.state })),
  };
}
