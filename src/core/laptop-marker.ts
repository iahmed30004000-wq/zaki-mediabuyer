/**
 * «ما اشتغلت: بدها اللابتوب» (v7 · 1-B, D242) — pure. A step that needs the owner's computer (his browser, WhatsApp, his machine) is logged by the routine as FAILED with a fixed note
 * (docs/CLAUDE_ROUTINE.md, the «ممنوعات» list). That is not a failure of the work: nothing broke, it waits for a computer. The site reads the marker and says so, in its own word, and never counts it
 * as failed. The marker is pinned to the routine's text by tests/step-1b-laptop-marker.test.ts: change one and the test stops.
 */
import { ammanKey } from "./dates";
import type { NodeStates } from "./workflow-pure";

/** The words the routine writes in the note of the step (docs/CLAUDE_ROUTINE.md). */
export const LAPTOP_MARKER = "بدها كمبيوتر المالك";
/** What the screens say instead of «وقفت». */
export const LAPTOP_WORD = "ما اشتغلت: بدها اللابتوب";

const hasMarker = (s: { note?: unknown; error?: unknown }): boolean => [s.note, s.error].some((t) => typeof t === "string" && t.includes(LAPTOP_MARKER));

/** Did the run fail ONLY because of the marker? Every failed step carries it: one that really broke, next to a laptop one, is a real failure and keeps its error in view. */
export const needsLaptop = (nodeStates: NodeStates | null | undefined): boolean => {
  const failed = Object.values(nodeStates ?? {}).filter((s) => s.status === "failed");
  return failed.length > 0 && failed.every(hasMarker);
};

/** A run that ended as failed only because of the marker. */
export const failedForLaptop = (run: { status: string; nodeStates?: NodeStates | null }): boolean => run.status === "failed" && needsLaptop(run.nodeStates);

/** One notice a day at most, for all the tasks together: the key is the Amman day. */
export const laptopNoticeKey = (at: Date): string => `run.laptop:${ammanKey(at)}`;
