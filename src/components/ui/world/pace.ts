/**
 * WORLD · T2b — HOW MUCH THE MAP MAY DO IN ONE BREATH. After the first frame the map is put together in small steps (a file parsed, a character built, a name tag painted). Each step says how long it took (`spend`), and before the next one `breathe()` lets the page
 * have a quiet moment (`idleTurn`) once the steps since the last quiet moment add up to `TURN_MS`: a long task is 50 ms, so the page never waits more than about this much for a touch, and a fast machine (steps of a few milliseconds) does several in one turn instead of one per frame.
 * One budget for the whole map, shared by whoever works: the files, the characters and the tags. No three.js here.
 */
import { idleTurn } from "./idle";

/** The work a turn may hold before the page gets a quiet moment (ms): under the 50 ms of a long task, with the step that crossed the line. */
export const TURN_MS = 24;
let work = 0;

/** Writes down that a step took `ms`. */
export function spend(ms: number): void {
  if (ms > 0) work += ms;
}

/** Runs a step and writes its time down. */
export async function timed<T>(step: () => Promise<T> | T): Promise<T> {
  const t = performance.now();
  try {
    return await step();
  } finally {
    spend(performance.now() - t);
  }
}

/** A quiet moment if the steps since the last one add up to a turn; nothing (no wait at all) otherwise. */
export async function breathe(limitMs = 80): Promise<void> {
  if (work < TURN_MS) return;
  work = 0;
  await idleTurn(limitMs);
}

/** Starts the count again (tests). */
export function resetPace(): void {
  work = 0;
}
