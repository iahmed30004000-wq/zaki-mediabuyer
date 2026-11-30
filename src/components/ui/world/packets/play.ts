/**
 * W3-packets-steam — WHICH packets to play (pure). A data packet is a real finished step (`state.events.packets`). The client plays each one once, by `id`, and only if it is fresh: the first snapshot at page load carries events up to `WORLD_EVENT_MAX_AGE_S` old,
 * and replaying those as if they just happened would be faking activity — so only an event within the last `PACKET_PLAY_WINDOW_S` seconds (by the site's own clock, `state.at`, never the phone's) flies. Everything seen is remembered, played or not.
 */
import { WORLD_EVENT_MAX_AGE_S } from "@/core/world";

/** only a packet this young (seconds before the snapshot) flies */
export const PACKET_PLAY_WINDOW_S = 12;
/** an event stamped further than this after the snapshot is a broken clock: ignored */
export const PACKET_FUTURE_SLACK_S = 5;
/** the set of played ids never grows past this (the oldest are forgotten; their events are long past the age window) */
export const PLAYED_CAP = 400;

/** How old (seconds) an event is at `refMs`; null when its `at` is not a date. */
export function ageSeconds(at: string, refMs: number): number | null {
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? (refMs - ms) / 1000 : null;
}

/** The snapshot's own time in ms (its `at`), else the phone's now. */
export function refMsOf(snapshotAt: string, nowMs: number = Date.now()): number {
  const ms = Date.parse(snapshotAt);
  return Number.isFinite(ms) ? ms : nowMs;
}

/**
 * The packets of this snapshot to play now, oldest first. Every id seen is added to `played` (so an old one at page load is never played later either); an id already in `played` is skipped.
 */
export function takeNewPackets<T extends { id: string; at: string }>(packets: readonly T[], played: Set<string>, refMs: number, windowS: number = PACKET_PLAY_WINDOW_S): T[] {
  const win = Math.min(windowS, WORLD_EVENT_MAX_AGE_S);
  const out: { p: T; ms: number }[] = [];
  for (const p of packets) {
    if (played.has(p.id)) continue;
    played.add(p.id);
    const age = ageSeconds(p.at, refMs);
    if (age == null || age > win || age < -PACKET_FUTURE_SLACK_S) continue;
    out.push({ p, ms: Date.parse(p.at) });
  }
  while (played.size > PLAYED_CAP) {
    const first = played.values().next();
    if (first.done) break;
    played.delete(first.value);
  }
  return out.sort((a, b) => a.ms - b.ms).map((x) => x.p);
}
