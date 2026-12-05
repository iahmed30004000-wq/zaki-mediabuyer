/**
 * THE OFFICE'S WHOLE LOAD, kept 4 seconds (D211): the office, the world's snapshot, the decisions at the door and the goals — ~29 database calls for a page that refreshes by itself. The answer is shared between requests for the same
 * person and country for 4 s, and it is dropped AT ONCE by any write this process makes (an approval, a hand-off, an edit of a task, the team…: `writeEpoch` is part of the key), so what the owner just did is what the next load shows.
 * Only what the worker (another process) changed waits the few seconds. Off in tests and in the worker (`memo`).
 */
import type { Caller } from "./auth";
import type { OfficeView } from "@/core/office";
import type { WorldSnapshot } from "@/core/world";
import { listGoals } from "./goals";
import { officeDecisions } from "./inbox";
import { memo } from "./memo";
import { loadOfficeWithRows } from "./office";
import { writeEpoch } from "./read-cache";
import { loadWorldSnapshot } from "./world-snapshot";

export const OFFICE_MEMO_MS = 4_000;
/** How many of the owner's open decisions the office reads (the three at the door are drawn; the sheet of a desk shows the ones of his job). */
export const DECISIONS_READ = 24;

type Door = Awaited<ReturnType<typeof officeDecisions>>;
type Goals = Awaited<ReturnType<typeof listGoals>>;
export interface OfficeBundle {
  office: OfficeView;
  world: WorldSnapshot | null;
  door: Door;
  goals: Goals;
}

async function read(me: Caller | null, country: string): Promise<OfficeBundle> {
  const [{ view: office, rows }, door, goals] = await Promise.all([
    loadOfficeWithRows(),
    me ? officeDecisions(me, country, DECISIONS_READ).catch(() => ({ items: [], count: 0 })) : Promise.resolve({ items: [], count: 0 }),
    listGoals({ country }).catch(() => []),
  ]);
  const world = await loadWorldSnapshot(new Date(), office, rows).catch(() => null);
  return { office, world, door, goals };
}

/** The key a kept answer lives under: the writes made so far, the person (his role decides what he sees) and the country. A write changes the key, so nothing older than it is ever served. */
export const officeKey = (me: Pick<Caller, "id" | "role" | "demo"> | null, country: string, epoch: number): string => `office:${epoch}:${me ? `${me.demo ? "demo" : me.id}:${me.role}` : "none"}:${country}`;

/** One person's office under one country; `me` null reads without a person (nothing at the door). */
export function loadOfficeBundle(me: Caller | null, country: string): Promise<OfficeBundle> {
  return memo(officeKey(me, country, writeEpoch()), OFFICE_MEMO_MS, () => read(me, country));
}
