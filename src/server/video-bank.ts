/**
 * Step 16 · the server half of the video bank (the rules are src/core/video-bank.ts):
 *   - the roll-up: every video's numbers over its whole run, built ON DEMAND from the per-ad per-day rows and stored as one snapshot (a page view reads the stored copy, never a sum over history);
 *   - the proposal: limits worked out from the owner's own history, never in force until he approves them;
 *   - the approval: the one write of the limits, owner only, logged in the same transaction.
 */
import { addDays, ammanKey } from "@/core/dates";
import { MAX_DAYS, type CreativeRow } from "@/core/creative-performance";
import { lifetimes, parseLimits, proposeLimits, type Lifetime, type Proposal, type VideoLimits } from "@/core/video-bank";
import { loadCreativePerformance } from "./creative-performance";
import { getSetting, mutateSetting, setSetting } from "./settings";

/** A technical bound on one roll-up (six windows of the door's own width), not a business number. */
const WINDOWS = 6;
const KEEP = 1000;

export interface Snapshot {
  builtAt: string;
  days: { from: string; to: string };
  lives: Lifetime[];
  proposal: Proposal;
}

export async function loadVideoBank(): Promise<{ limits: VideoLimits | null; approvedAt: string | null; snapshot: Snapshot | null }> {
  try {
    const approved = (await getSetting("video.limits")) as { limits?: unknown; approvedAt?: string } | null;
    const limits = approved ? parseLimits(approved.limits) : null;
    return { limits, approvedAt: limits ? (approved?.approvedAt ?? null) : null, snapshot: ((await getSetting("video.lifetime")) as Snapshot | null) ?? null };
  } catch {
    // unreadable = nothing approved: no video gets a verdict
    return { limits: null, approvedAt: null, snapshot: null };
  }
}

/** Builds and stores the snapshot. The limits in force are untouched: this only PROPOSES. */
export async function rollupVideos(now = new Date(), by: string | null = null): Promise<Snapshot> {
  const to = ammanKey(now);
  const rows: CreativeRow[] = [];
  let end = to;
  let from = to;
  for (let i = 0; i < WINDOWS; i++) {
    from = addDays(end, -(MAX_DAYS - 1));
    rows.push(...(await loadCreativePerformance(from, end, now)).rows);
    end = addDays(from, -1);
  }
  const lives = lifetimes(rows);
  const snapshot: Snapshot = { builtAt: now.toISOString(), days: { from, to }, lives: lives.slice(0, KEEP), proposal: proposeLimits(lives) };
  await setSetting("video.lifetime", snapshot as never, by);
  return snapshot;
}

export class LimitsError extends Error {}

/** The owner approves a set of limits (the proposal as it is, or as he edited it). Logged with before and after in the setting's own transaction. */
export async function approveLimits(raw: unknown, by: string): Promise<VideoLimits> {
  const limits = parseLimits(raw);
  if (!limits) throw new LimitsError("الأرقام مش صحيحة");
  await mutateSetting(
    "video.limits",
    async (current, tx) => {
      await tx.auditLog.create({ data: { actorType: "user", actorId: by, action: "video.limits.approve", targetType: "video_limits", targetId: "bank", before: (current ?? null) as never, after: limits as never } });
      return { value: { limits, approvedAt: new Date().toISOString(), by } as never, result: null };
    },
    by,
  );
  return limits;
}
