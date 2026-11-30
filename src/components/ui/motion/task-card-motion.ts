import type { CardMotion, PieceMotion } from "@/core/motion";
import type { Lamp } from "@/core/run-state";
import type { WordState } from "@/core/state-word";
import "./task-card-motion.css";

/**
 * LANE W4-task-card-motion — what a task card and its pieces wear for the REAL state of a run (docs/lego/world-pack/PROMPT.md, W4).
 * The rules of this file: nothing here is a timer and nothing is guessed. A piece rings only while the run says it is running; the current flows through the done pieces only while the
 * run is going; a piece flips in only when two real snapshots of the same run differ (`completedPieces`); a piece sparks (`zap`) only when a hand-off to Claude is really open for the step
 * (`claudeTook`), otherwise the failed piece just looks failed. Pure: no React, no clock, no DOM — the classes live in `task-card-motion.css` (transform / opacity / light only, all of it
 * inside `prefers-reduced-motion: no-preference`; idle is calm).
 */

/** What the card needs to remember about a run to know, on the next render, what changed. */
export interface StepSnap {
  id: string;
  lamp: Lamp;
}
export interface CardSnap {
  state: WordState;
  steps: readonly StepSnap[];
  /** a hand-off to Claude is really open for the step that stopped (never inferred from the state alone) */
  claudeTook: boolean;
}

/** The motion a card shows for the change between two renders: one-shots only. */
export interface CardFx {
  card: CardMotion;
  /** the indexes of the pieces that finished between the two renders (they flip in once) */
  just: readonly number[];
}
export const NO_FX: CardFx = { card: "idle", just: [] };

/** The states in which a run is going (or waiting) and may finish. */
const LIVE: ReadonlySet<WordState> = new Set<WordState>(["run", "approval", "stuck", "queued"]);
/** The states of a stopped step. */
const STOPPED: ReadonlySet<WordState> = new Set<WordState>(["fail", "stuck"]);

/** The motion of a piece from its lamp. */
export function pieceMotionOf(lamp: Lamp): PieceMotion {
  if (lamp === "run") return "running";
  if (lamp === "done") return "done";
  if (lamp === "fail") return "failed";
  return "idle";
}

/** The piece a run is on now: the one running, else the one that stopped or waits. `null` when none. */
export function currentIndex(steps: readonly Pick<StepSnap, "lamp">[]): number | null {
  const run = steps.findIndex((s) => s.lamp === "run");
  if (run >= 0) return run;
  const stop = steps.findIndex((s) => s.lamp === "fail" || s.lamp === "wait");
  return stop >= 0 ? stop : null;
}

/** The piece that stopped, when it really has a hand-off to Claude: the one that sparks. Otherwise `null` — a failed piece nobody took is only red. */
export function zapIndex(snap: Pick<CardSnap, "steps" | "claudeTook" | "state">): number | null {
  if (!snap.claudeTook || !STOPPED.has(snap.state)) return null;
  const i = snap.steps.findIndex((s) => s.lamp === "fail");
  return i >= 0 ? i : null;
}

/** The share of the belt that is filled (0–100) — the done pieces and half of the current one — or `null` when the run is on no piece (no belt is drawn). */
export function beltPercent(steps: readonly Pick<StepSnap, "lamp">[]): number | null {
  const cur = currentIndex(steps);
  if (cur === null || steps.length === 0) return null;
  return Math.round(((cur + 0.5) / steps.length) * 100);
}

/**
 * The pieces that finished between two renders of the SAME run: done now, and seen before as something else. A piece the earlier render did not have is not counted (no flip for what was
 * simply not known yet), and the first render (`prev` null) flips nothing.
 */
export function completedPieces(prev: readonly StepSnap[] | null, next: readonly StepSnap[]): number[] {
  if (!prev) return [];
  const before = new Map(prev.map((s) => [s.id, s.lamp]));
  const out: number[] = [];
  next.forEach((s, i) => {
    const was = before.get(s.id);
    if (s.lamp === "done" && was !== undefined && was !== "done") out.push(i);
  });
  return out;
}

/**
 * What changed between two renders of a card: the pieces that finished, a run that has just stopped («failed» — the card jolts once), a run that has just finished («lap» — one ring of
 * light). A first render, or the same state again, is calm (`NO_FX`). While a run goes the card is «running».
 */
export function fxBetween(prev: CardSnap | null, next: CardSnap): CardFx {
  const just = completedPieces(prev?.steps ?? null, next.steps);
  if (!prev) return next.state === "run" ? { card: "running", just } : NO_FX;
  if (LIVE.has(prev.state) && next.state === "done") return { card: "lap", just };
  if (!STOPPED.has(prev.state) && STOPPED.has(next.state)) return { card: "failed", just };
  if (next.state === "run") return { card: "running", just };
  return just.length ? { card: "idle", just } : NO_FX;
}

/** A remembered render is worth animating from only while it is fresh: a card seen a minute ago is a card the owner left, and what changed meanwhile is news, not motion. */
export const isFresh = (seenAt: number, now: number, maxMs = 60_000): boolean => now - seenAt >= 0 && now - seenAt <= maxMs;

/** A signature of what a card shows, to know when to compare. */
export const snapSignature = (s: CardSnap): string => `${s.state}|${s.claudeTook ? 1 : 0}|${s.steps.map((x) => `${x.id}:${x.lamp}`).join(",")}`;

/** Should the card carry the moving chain (the tiles, the ring, the belt)? Only while a run is really going, or while Claude has really taken a stopped step. */
export const showsChain = (s: Pick<CardSnap, "state" | "steps" | "claudeTook">): boolean => s.steps.length > 0 && (s.state === "run" || zapIndex(s) !== null);

/** The words of the pill that replaces «وقفت» when Claude has really taken the step. */
export const CLAUDE_TOOK_WORD = "انقطعت · Claude استلم";

/** The classes of a card for a motion. `failed` is the one-shot jolt (the run has JUST stopped), `lap` the one ring of light (it has JUST finished), `running` the live card; idle wears nothing. */
export const cardMotionClass = (s: CardMotion): string => {
  switch (s) {
    case "running":
      return "zk-tc zk-tc--run";
    case "failed":
      return "zk-tc zk-tc--jolt";
    case "lap":
      return "zk-tc zk-tc--lap";
    default:
      return "";
  }
};

export interface PieceFx {
  /** the piece has just finished: it flips in once */
  just?: boolean;
  /** Claude has really taken the step: the piece sparks */
  zap?: boolean;
  /** the run is going: the current flows through a done piece */
  flow?: boolean;
}

/** The classes of a piece for a motion (idle wears none: calm). */
export const pieceMotionClass = (s: PieceMotion, fx: PieceFx = {}): string => {
  switch (s) {
    case "running":
      return "zk-pc zk-pc--cur";
    case "done":
      return ["zk-pc zk-pc--done", fx.flow ? "zk-pc--flow" : "", fx.just ? "zk-pc--just" : ""].filter(Boolean).join(" ");
    case "failed":
      return ["zk-pc zk-pc--fail", fx.zap ? "zk-pc--zap" : ""].filter(Boolean).join(" ");
    default:
      return "";
  }
};
