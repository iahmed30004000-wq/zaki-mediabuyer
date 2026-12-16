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

let running = false;

/** Reads the real numbers (the heavy read of the colour screen), keeps the copy, answers it. A second press while one runs says so. */
export async function refreshVerdictSnapshot(now = new Date()): Promise<VerdictSnap> {
  if (running) throw new Error("الحكم عم ينحسب هلق، استنى شوي");
  running = true;
  try {
    const snap = snapOf(await planVideoVerdicts(now), now);
    await db.setting.upsert({ where: { key: "verdict.snapshot" }, create: { key: "verdict.snapshot", value: snap as never, version: 1, updatedBy: null }, update: { value: snap as never } });
    return snap;
  } finally {
    running = false;
  }
}
