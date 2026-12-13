/**
 * THE OLD REQUESTS (v7 · 1-B, D242) — pure. Requests for the owner's decision that a scheduled slot opened BEFORE the end rule existed, and that are already past the end the rule gives them.
 * The deploy never closes one by itself: they are listed on ONE home card «طلبات قديمة: N», with the moment the list was drawn, and the owner closes them all (in fixed batches, each one checked and written
 * to the log) or keeps them.
 */
export const CLOSE_BATCH = 25;
/** The most one press closes (the card says how many are left, and the owner presses again). */
export const CLOSE_MAX = 200;
/** The most ids «خلّيها» remembers (the oldest are forgotten first). */
export const KEPT_MAX = 500;

export interface OldRequest {
  id: string;
  createdAt: Date;
}

/** Split ids into the fixed batches a «close all» walks through. */
export function batchesOf<T>(ids: readonly T[], size = CLOSE_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/** What a «close all» pressed with the list drawn at `until` is allowed to touch: only requests that were already in that list (made before it was drawn), never ones kept, at most `CLOSE_MAX`. */
export function closable(list: readonly OldRequest[], until: Date, kept: readonly string[], max = CLOSE_MAX): OldRequest[] {
  const keep = new Set(kept);
  return list.filter((r) => r.createdAt.getTime() <= until.getTime() && !keep.has(r.id)).slice(0, max);
}

/** Add ids to the remembered ones, oldest forgotten first. */
export function remember(kept: readonly string[], ids: readonly string[]): string[] {
  return [...new Set([...kept, ...ids])].slice(-KEPT_MAX);
}
