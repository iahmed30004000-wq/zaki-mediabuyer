/**
 * D339 · the stored copy of the video verdicts (src/core/verdict-snapshot.ts): written by «حدّث الحكم» only, read by the campaigns table. One setting row, no version history (it is rebuilt every press). Nothing goes to Meta, nothing is stopped, no one is told.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { EMPTY_SNAP, parseSnap, snapOf, type VerdictSnap } from "@/core/verdict-snapshot";
import { planVideoVerdicts } from "./video-verdict-plan";

export async function readVerdictSnapshot(): Promise<VerdictSnap> {
  const snap = parseSnap(await getSetting("verdict.snapshot").catch(() => null));
  return snap.builtAt ? snap : EMPTY_SNAP;
}

export class VerdictBusy extends Error {}

let runningSince = 0;
/** a read that never came back frees the door after this long */
const STALE_MS = 90_000;
/** the least time between two reads (the owner's press never turns into a loop on the ads) */
export const MIN_GAP_MS = 30_000;

/**
 * Reads the real numbers (the heavy read of the colour screen), keeps the copy, answers it. A second press while one runs says so; a press right after a good one answers that one.
 * A read that found nothing to judge (a gate) never overwrites the colours the table shows. The write is one row without history on purpose (it is rebuilt every press): it does not go through `setSetting`.
 */
export async function refreshVerdictSnapshot(now = new Date()): Promise<{ snap: VerdictSnap; fresh: boolean }> {
  if (runningSince && now.getTime() - runningSince < STALE_MS) throw new VerdictBusy("الحكم عم ينحسب هلق، استنى شوي");
  runningSince = now.getTime();
  try {
    const last = await readVerdictSnapshot();
    if (last.builtAt && now.getTime() - Date.parse(last.builtAt) < MIN_GAP_MS) return { snap: last, fresh: false };
    const snap = snapOf(await planVideoVerdicts(now), now);
    if (snap.gate) return { snap: last.builtAt ? { ...last, gate: snap.gate } : snap, fresh: false };
    await db.setting.upsert({ where: { key: "verdict.snapshot" }, create: { key: "verdict.snapshot", value: snap as never, version: 1, updatedBy: null }, update: { value: snap as never } });
    return { snap, fresh: true };
  } finally {
    runningSince = 0;
  }
}
