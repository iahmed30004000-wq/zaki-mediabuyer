/**
 * LANE P3-tasks — what a task card wears for the REAL state of a run. The pure rules of src/components/ui/motion/task-card-motion.ts (lane W4, tested there), kept here because src/lego never imports the site's components
 * (tests/lego-outside.test.ts). Nothing is a timer and nothing is guessed: a piece flips in only when two real renders of the same run differ (`completedPieces`), a card jolts once when a run has just stopped and lights its ring once when
 * it has just finished (`fxBetween`), and a piece sparks only when a request for Claude is really open (`zapIndex`). Pure: no React, no clock, no DOM.
 */
import type { Lamp } from "@/core/run-state";
import type { WordState } from "@/core/state-word";

export interface StepSnap {
  id: string;
  lamp: Lamp;
}
export interface CardSnap {
  state: WordState;
  steps: readonly StepSnap[];
  claudeTook: boolean;
}
export type CardMotion = "idle" | "running" | "failed" | "lap";
export interface CardFx {
  card: CardMotion;
  /** the pieces that finished between the two renders (they flip in once) */
  just: readonly number[];
}
export const NO_FX: CardFx = { card: "idle", just: [] };

const LIVE: ReadonlySet<WordState> = new Set<WordState>(["run", "approval", "stuck", "queued"]);
const STOPPED: ReadonlySet<WordState> = new Set<WordState>(["fail", "stuck"]);

/** The piece a run is on now: the one running, else the one that stopped or waits. `null` when none. */
export function currentIndex(steps: readonly { lamp: Lamp }[]): number | null {
  const run = steps.findIndex((s) => s.lamp === "run");
  if (run >= 0) return run;
  const stop = steps.findIndex((s) => s.lamp === "fail" || s.lamp === "wait");
  return stop >= 0 ? stop : null;
}

/** The pieces that finished between two renders of the SAME run (a piece the earlier render did not have is not counted; a first render flips nothing). */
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

/** What changed between two renders of a card: the pieces that finished, a run that has just stopped (the card jolts once), a run that has just finished (one ring of light). A first render, or the same state again, is calm. */
export function fxBetween(prev: CardSnap | null, next: CardSnap): CardFx {
  const just = completedPieces(prev?.steps ?? null, next.steps);
  if (!prev) return next.state === "run" ? { card: "running", just } : NO_FX;
  if (LIVE.has(prev.state) && next.state === "done") return { card: "lap", just };
  if (!STOPPED.has(prev.state) && STOPPED.has(next.state)) return { card: "failed", just };
  if (next.state === "run") return { card: "running", just };
  return just.length ? { card: "idle", just } : NO_FX;
}

/** A remembered render is worth animating from only while it is fresh: a card seen a minute ago is a card the owner left. */
export const isFresh = (seenAt: number, now: number, maxMs = 60_000): boolean => now - seenAt >= 0 && now - seenAt <= maxMs;

/** A signature of what a card shows, to know when to compare. */
export const snapSignature = (s: CardSnap): string => `${s.state}|${s.claudeTook ? 1 : 0}|${s.steps.map((x) => `${x.id}:${x.lamp}`).join(",")}`;
