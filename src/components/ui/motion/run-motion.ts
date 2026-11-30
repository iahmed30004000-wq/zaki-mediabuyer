import type { PieceMotion } from "@/core/motion";
import "./run-motion.css";

/**
 * LANE W4-builder-run-motion — what the running piece of the builder's run view wears (the page of a run, `/tasks/[key]/runs/[id]`, and the chain on a task's page).
 * Pure: a real state goes in (the state of a piece, the lamp of a step, the states of the last run), class names and sets come out. It never reads a clock and never invents activity:
 * a piece is `running` only when the run data says so, and a chain that runs nothing gets no class at all, so the CSS has nothing to move.
 * Owned paths: this file, `run-motion.css`, `src/components/ui/run-steps.tsx`, `src/components/tasks/piece-chain-view.tsx`, `src/components/tasks/task-chain.tsx`, `tests/run-motion.test.ts`.
 */

/** The class of a piece (or a step) for what it is really doing: the current one, a finished one, a failed one. A calm piece wears none. */
export const runPieceClass = (s: PieceMotion): string => {
  if (s === "running") return "rm-piece rm-running";
  if (s === "done") return "rm-piece rm-done";
  if (s === "failed") return "rm-piece rm-failed";
  return "";
};

/** The words of a piece state (`PieceState` of piece.tsx) in the motion vocabulary: `stopped` is the failed one; waiting, resting, off and selected are calm. */
export const motionOfPieceState = (state: string | undefined): PieceMotion => {
  if (state === "running") return "running";
  if (state === "done") return "done";
  if (state === "stopped") return "failed";
  return "idle";
};

/** The lamp of a rope step (`Lamp` of run-state.ts) in the motion vocabulary. `missed` (never ran) and `wait` (needs the owner) are calm. */
export const motionOfLamp = (lamp: string | undefined): PieceMotion => {
  if (lamp === "run") return "running";
  if (lamp === "done") return "done";
  if (lamp === "fail") return "failed";
  return "idle";
};

/** Is the chain alive? A run is going, or it waits on the owner (the current still flows through the finished pieces); a finished or untouched chain is calm. */
export const chainIsLive = (states: Iterable<string | undefined>): boolean => {
  for (const s of states) if (s === "running" || s === "waiting" || s === "run" || s === "wait") return true;
  return false;
};

/** The class of the chain (the box that holds the pieces): `rm-live` only while it is alive. */
export const runChainClass = (live: boolean): string => (live ? "rm-chain rm-live" : "rm-chain");

/**
 * The pieces that finished since the render before: they flip in once. The first render has no «before» (`prev` is null), so a page that opens on a finished run flips nothing;
 * a piece that was already done stays quiet; one that is new to the map and arrives done counts (the run moved while the page was away).
 */
export const justCompleted = (prev: Readonly<Record<string, string>> | null | undefined, next: Readonly<Record<string, string>>): string[] => {
  if (!prev) return [];
  return Object.keys(next).filter((id) => next[id] === "done" && prev[id] !== "done");
};

/** The lag of the nth finished piece in the flow of the current, so the glint walks down the chain instead of flashing all at once: 0 … 5 steps of 0.25 s. */
export const flowStep = (index: number): number => (Number.isFinite(index) && index > 0 ? Math.floor(index) % 6 : 0);
