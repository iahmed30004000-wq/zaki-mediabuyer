/**
 * LEGO · L6 — WHO CARRIES A PIECE OUT (docs/lego/SPEC.md): three independent choices — the tool (the piece), the place (a system), the doer. When the owner chose nobody, the site picks, by the rule below, and says
 * why. Pure: the actors, their order on the office floor and what each reported about each system are parameters.
 *
 *   1. the owner's own pieces (an approval) are his;
 *   2. a piece that names somebody («سلّم لـ سارة») is that one's;
 *   3. THE SITE FIRST when it can (the mechanical pieces — remove repeats, count, compare … — and a system whose adapter it has);
 *   4. D209: the job's own assignee — a step nobody was chosen for is carried out by whoever the task is for (not by the first desk, and not by the site, which only does what it really runs). He stands even when he reported «cut» from the system: the screen then says so in red (`cutFor`), it does not move the step to somebody else behind his back;
 *   5. then the AGENTS in the order of their desks (the owner reorders them in the office): the first one that is switched on, that thinks when the piece thinks, and that is not cut off from the piece's system — only when the job has no assignee that can do it;
 *   6. nobody fits: `none` — and the screen says so on the piece and on the desk.
 * A piece the doer cannot carry out (a failure, a timeout, a cut link) goes to Claude through the handoff queue, and when Claude was the doer, to the owner (`fallbackAssignee`).
 */
import { isClaude } from "./handoff";
import { isPieceKey, pieceDef, type Doer, type Slots } from "./pieces";

export interface DoerActor {
  key: string;
  kind: "agent" | "person";
  active: boolean;
  thinks: boolean;
  /** the owner's order of desks (null = after the ordered ones, by key) */
  deskOrder: number | null;
}
export interface DoerReach {
  actorKey: string;
  system: string;
  state: string;
}
export interface DoerCtx {
  actors: readonly DoerActor[];
  reach: readonly DoerReach[];
  /** the systems the site itself can run, and with which capabilities (an adapter exists and is connected) — L10 fills it */
  siteSystems?: Readonly<Record<string, readonly string[]>>;
  /** D209: the job's own assignee — the default doer of a step nobody was chosen for (unless the site really runs it) */
  jobAssignee?: string | null;
}

/** Who can do each piece, by its nature (A.1 · A.4). */
export type Nature = "owner" | "named" | "site" | "think" | "reach" | "thinkreach";
export const NATURE: Readonly<Record<string, Nature>> = {
  read: "reach", search: "reach", watch: "reach",
  dedupe: "site", filter: "site", top: "site", calc: "site", compare: "site", count: "site", match: "site", split: "site", name: "site",
  sum: "think", classify: "think", score: "think", write: "think", extract: "think", see: "think", deep: "think", image: "thinkreach", voice: "thinkreach", video: "thinkreach",
  approve: "owner", if: "site", wait: "site",
  hand: "named", ask: "named", remind: "site", draft: "think", audit: "think", msg: "reach",
  post: "reach", rows: "reach", save: "reach", upload: "reach", publish: "reach", card: "reach", act: "reach", actif: "reach", notify: "site",
};

export type Why = "owner" | "named" | "site" | "job" | "desk" | "none";
export interface Skipped {
  key: string;
  reason: "inactive" | "not_thinking" | "cut" | "person";
  /** for a cut: the system */
  system?: string;
}
export interface DoerPick {
  doer: Doer | null;
  why: Why;
  /** the ones passed over, in the order of the desks, and why — so the screen can say «Gemini مقطوع عن الشيت» */
  skipped: Skipped[];
}

/** The system a piece is for (its `sys` word), when it has one. */
export const systemOf = (slots?: Slots): string | undefined => slots?.sys?.trim() || undefined;

/** May the site run this piece itself? The mechanical ones always; a piece on a system only when the site has that system's adapter for the capability. */
export function siteCan(piece: string, slots: Slots | undefined, ctx: { siteSystems?: DoerCtx["siteSystems"] }): boolean {
  const nature = NATURE[piece];
  if (nature === "site") return true;
  const def = pieceDef(piece);
  const sys = systemOf(slots);
  if (nature === "reach" && def?.cap && sys) return !!ctx.siteSystems?.[sys]?.includes(def.cap);
  return false;
}
const byDesk = (a: DoerActor, b: DoerActor) => (a.deskOrder ?? 1e9) - (b.deskOrder ?? 1e9) || a.key.localeCompare(b.key);

/** Is this actor cut off from this system, as he reported? (No report = not known to be cut: only «cut» excludes.) */
export const isCut = (reach: readonly DoerReach[], actorKey: string, system: string): boolean => reach.some((r) => r.actorKey === actorKey && r.system === system && r.state === "cut");

/** The doer for a piece nobody was chosen for. `chosen` is the owner's own choice: it always stands (the screen only warns when it cannot reach). */
export function bestActor(piece: { key: string; slots?: Slots }, ctx: DoerCtx, chosen?: Doer | null): DoerPick {
  if (chosen) return { doer: chosen, why: "named", skipped: [] };
  if (!isPieceKey(piece.key)) return { doer: null, why: "none", skipped: [] };
  const nature = NATURE[piece.key] ?? "reach";
  if (nature === "owner") return { doer: { key: "owner", kind: "person" }, why: "owner", skipped: [] };
  if (nature === "named") {
    const who = (piece.slots?.actor ?? piece.slots?.actors ?? "").split(",")[0]?.trim();
    if (!who) return { doer: null, why: "none", skipped: [] };
    const a = ctx.actors.find((x) => x.key === who);
    return a ? { doer: { key: a.key, kind: a.kind }, why: "named", skipped: [] } : { doer: null, why: "none", skipped: [] };
  }
  if (siteCan(piece.key, piece.slots, ctx)) return { doer: { key: "site", kind: "site" }, why: "site", skipped: [] };
  if (nature === "site") return { doer: { key: "site", kind: "site" }, why: "site", skipped: [] };

  const sys = nature === "think" ? undefined : systemOf(piece.slots);
  const skipped: Skipped[] = [];
  const thinking = nature === "think" || nature === "thinkreach";
  // D209: the task's own assignee carries a step nobody was chosen for; cut or not, he stands (the screen warns, the desks are not asked)
  const mine = ctx.jobAssignee ? ctx.actors.find((a) => a.key === ctx.jobAssignee && a.active) : undefined;
  if (mine && (mine.kind === "person" || !thinking || mine.thinks)) return { doer: { key: mine.key, kind: mine.kind }, why: "job", skipped: [] };
  for (const a of [...ctx.actors].sort(byDesk)) {
    if (a.kind !== "agent" || a.key === "site") continue;
    if (!a.active) {
      skipped.push({ key: a.key, reason: "inactive" });
      continue;
    }
    if (thinking && !a.thinks) {
      skipped.push({ key: a.key, reason: "not_thinking" });
      continue;
    }
    if (sys && isCut(ctx.reach, a.key, sys)) {
      skipped.push({ key: a.key, reason: "cut", system: sys });
      continue;
    }
    return { doer: { key: a.key, kind: "agent" }, why: "desk", skipped };
  }
  return { doer: null, why: "none", skipped };
}

/** The system a doer cannot reach for a piece (an agent that reported «cut»), or null. Shown on the piece (the red ring) and on the desk. */
export function cutFor(doer: Doer | null | undefined, piece: { slots?: Slots }, reach: readonly DoerReach[]): string | null {
  const sys = systemOf(piece.slots);
  if (!doer || doer.kind !== "agent" || !sys) return null;
  return isCut(reach, doer.key, sys) ? sys : null;
}

/** Where a piece goes when its doer cannot carry it out — a failure, a timeout, a cut link: Claude, through the handoff queue; when Claude was the doer, the owner. */
export function fallbackAssignee(doerKey: string | null | undefined): "claude" | "owner" {
  const d = doerKey ?? "claude";
  return isClaude(d) ? "owner" : "claude";
}

/** What the site says when a doer's link is cut (the words of the handoff). */
export const cutReason = (doerName: string, systemName: string): string => `${doerName} مقطوع عن ${systemName} — كمّلها بإيدك أو أعد الوصل`;
