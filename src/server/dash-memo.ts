/**
 * THE DASHBOARD'S FIRST SCREEN, KEPT 4 SECONDS (D213, the way the office is kept: D211). Each part of «لوحة التحكم» (what waits for him, the four numbers, the next three moments, the morning card) is read once and shared between requests of the same person and
 * country for 4 s. It is dropped AT ONCE by any write this process makes (`writeEpoch` is part of the key: an approval, a decision, a run he retried, a setting…), so what the owner just did is what the next load shows;
 * only what the worker (another process) changed waits the few seconds. Off in tests and in the worker (`memo`). Nothing here decides a number: it keeps the answer the code already computed.
 */
import type { Caller } from "./auth";
import { memo } from "./memo";
import { writeEpoch } from "./read-cache";

export const DASH_MEMO_MS = 4_000;

/** The person a kept answer belongs to: his role decides what he sees, a demo is its own. */
export const dashWho = (me: Pick<Caller, "id" | "role" | "demo"> | null): string => (me ? `${me.demo ? "demo" : me.id}:${me.role}` : "none");

/** The key of one kept part: the writes made so far, the part, the person and whatever else the answer depends on (the country, the options). */
export const dashKey = (part: string, me: Pick<Caller, "id" | "role" | "demo"> | null, extra: string, epoch: number): string => `dash:${epoch}:${part}:${dashWho(me)}:${extra}`;

/** Runs `read` once per key for 4 s (and once for the requests that ask while it runs). */
export function dashMemo<T>(part: string, me: Pick<Caller, "id" | "role" | "demo"> | null, extra: string, read: () => Promise<T>): Promise<T> {
  return memo(dashKey(part, me, extra, writeEpoch()), DASH_MEMO_MS, read);
}
