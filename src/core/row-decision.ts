/**
 * THE DECISION IS ON THE ROW (v7 · 1-B, D242) — pure. The task's row (today's list, the task page, the home section) carries the decision's own buttons and the line that says what he is deciding: no trip to another page.
 * They are the decision card's buttons in its compact form, and they call the same door as the card (`POST /api/approvals/[id]`, through `src/lib/call.ts`): not a second kind of button, not a second door.
 * THE ROW NEVER HIDES WHAT A DECISION IS ABOUT: the compact form is only for a request whose whole content fits the row (a message to the team, the preview of a post). A request that names an amount, carries numbers
 * or an effect, or comes from a step marked red, opens the FULL card in place on the row — everything the card shows today, still no other page.
 */
import type { InboxItem } from "./inbox";

/** What a row carries: the decision, and whether its compact form is enough. */
export interface RowDecision {
  item: InboxItem;
  compact: boolean;
}

/** A line that long still fits the row without hiding what the request is about. */
export const ROW_WHY_MAX = 160;

/** Does the whole request fit the row? Never when it names an amount, carries numbers or an effect, or when its step is red. */
export function fitsRow(item: Pick<InboxItem, "effect" | "numbers" | "preview" | "why">, redStep: boolean): boolean {
  if (redStep) return false;
  if (item.effect || (item.numbers?.length ?? 0) > 0) return false;
  return !!item.preview || (item.why ?? "").length <= ROW_WHY_MAX;
}

/** Puts the decision of each task on the card of its run that waits on the owner (one open request per task and step, so the task's own is the one). Cards that do not wait on a decision are returned as they are. */
export function attachDecisions<T extends { jobKey: string; state: string; decision?: RowDecision }>(cards: readonly T[], byJob: ReadonlyMap<string, RowDecision>): T[] {
  return cards.map((c) => {
    const d = c.state === "approval" ? byJob.get(c.jobKey) : undefined;
    return d ? { ...c, decision: d } : c;
  });
}
