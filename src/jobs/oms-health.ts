/**
 * IS THE OMS ANSWERING, AND SHOULD WE ASK IT AGAIN YET?
 *
 * The owner's rule (26/10): the media buyer must never be the thing that hurts the OMS. So:
 *   · one sync an hour at most — the worker's slot (`runOnce("oms.sync", "<date>T<hour>")`), never per page view;
 *   · after failures it backs off: 1 h, 2 h, 4 h, then every 8 h until one succeeds — no tight retry loop;
 *   · when the last real sync is older than 3 hours, every OMS-based figure is shown as «تقدير», not «حقيقي».
 * Pure functions over the `JobRun` rows, so the rule is tested without a database or a clock.
 */

export interface RunRow {
  status: string;
  startedAt: Date;
  finishedAt?: Date | null;
  stats?: unknown;
  error?: string | null;
}

export const STALE_AFTER_H = 3;
export const MAX_BACKOFF_H = 8;
const HOUR = 3_600_000;
const GRACE_MS = 5 * 60_000;

const statsOf = (r: RunRow) => (r.stats && typeof r.stats === "object" ? (r.stats as Record<string, unknown>) : {});
/** A run that actually read the OMS (not a skip and not a back-off). */
const isRealSync = (r: RunRow) => r.status === "ok" && typeof statsOf(r).orders === "number";
const isPause = (r: RunRow) => r.status === "ok" && !isRealSync(r);

/** When the last REAL sync finished — a skipped or backed-off slot is not a sync. */
export function lastOmsSync(runs: RunRow[]): Date | null {
  const hit = [...runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).find(isRealSync);
  return hit ? (hit.finishedAt ?? hit.startedAt) : null;
}

/** What the last pull that really asked the OMS ran into, as the adapter said it; null when it went through whole (audit fix A1). */
export function omsLastProblem(runs: RunRow[]): { half: "orders" | "products" | "costs"; error: string } | null {
  const last = [...runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).find((r) => r.status === "failed" || isRealSync(r));
  if (!last) return null;
  if (last.status === "failed") return { half: "orders", error: last.error ?? "" };
  const s = statsOf(last);
  if (typeof s.productsError === "string") return { half: "products", error: s.productsError };
  if (typeof s.costsRefused === "string") return { half: "costs", error: s.costsRefused };
  return null;
}

/** How far back a pull reaches: the last 3 days, or — after an outage — back to a little before the last real pull, never more than 30 days. */
export const OMS_PULL_DAYS = 3;
export const OMS_PULL_MAX_DAYS = 30;
export function omsPullSince(now: Date, lastReal: Date | null): Date {
  const day = 24 * HOUR;
  const normal = now.getTime() - OMS_PULL_DAYS * day;
  const fromLast = lastReal ? lastReal.getTime() - HOUR : normal;
  return new Date(Math.max(now.getTime() - OMS_PULL_MAX_DAYS * day, Math.min(normal, fromLast)));
}

/** The slot of the one pull that follows a (re)link: its own name, so the hour's slot (maybe already used by a «not linked» skip) does not hold it back. */
export const linkSlot = (linkedAt: Date | null): string | null => (linkedAt ? `link-${linkedAt.getTime()}` : null);

/** The slot of the one pull that follows a new version of the site: what failed on the old code is tried on the new one at once, not after its wait. */
export const versionSlot = (version: string | null | undefined): string | null => (version?.trim() ? `version-${version.trim()}` : null);

export function omsStale(last: Date | null, now: Date = new Date()): boolean {
  return !last || now.getTime() - last.getTime() > STALE_AFTER_H * HOUR;
}

/**
 * Whether this hour's slot should leave the OMS alone. Counts the failures since the last real sync (skipped and
 * backed-off slots neither break nor extend the run), and waits 2^(n−1) hours after the latest, capped at 8.
 * `linkedAt`: when the address or token was last saved from the site — failures up to then are ignored.
 */
export function omsBackoff(runs: RunRow[], now: Date = new Date(), linkedAt: Date | null = null): { wait: boolean; failures: number; until: Date | null } {
  const recent = [...runs].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  let failures = 0;
  let lastFailure: Date | null = null;
  for (const r of recent) {
    if (isRealSync(r)) break;
    // R-26: a failure from before the link was (re)saved was the OMS «not linked» (or the old token) — it says nothing about the new one
    if (linkedAt && r.startedAt.getTime() <= linkedAt.getTime()) break;
    if (isPause(r)) continue;
    if (r.status === "failed") {
      failures++;
      lastFailure ??= r.startedAt;
    }
  }
  if (failures === 0 || !lastFailure) return { wait: false, failures, until: null };
  const until = new Date(lastFailure.getTime() + Math.min(2 ** (failures - 1), MAX_BACKOFF_H) * HOUR);
  // Five minutes of grace: the hourly slot starts a few hundred ms later or earlier each time, and a one-hour wait
  // must not quietly become two because the clock read 11:05:00.1 against a failure at 10:05:00.3.
  return { wait: now.getTime() < until.getTime() - GRACE_MS, failures, until };
}
