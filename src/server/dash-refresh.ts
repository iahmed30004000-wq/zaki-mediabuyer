import { ammanKey } from "@/core/dates";
import { GENERAL } from "@/core/country-scope";
import { homePlan } from "@/core/home";
import { isDemo } from "@/core/readiness";
import { loadCompare } from "@/lib/compare-view";
import { computedAlerts } from "@/lib/today-view";
import { db } from "./db";
import { DASH_SNAPSHOT_EVERY_MS, DASH_SNAPSHOT_KEY, needsKey, type DashSnapshot, type StoredNeeds } from "./dash-snapshot";
import { computeNeeds } from "./needs";
import { countWaiting } from "@/lib/inbox-count";
import { loadHomeTasks } from "@/lib/tasks-view";
import { loadPlaces } from "./places";

const OWNER = { id: "worker", role: "OWNER" as const, demo: false };

/** What waits for the owner under each country choice he can pick (عام + every active country) and «بلا بلد» — made like the screen makes it (`computeNeeds`). */
async function ownerNeeds(): Promise<{ needs: Record<string, StoredNeeds>; badges: Record<string, number>; upcoming: DashSnapshot["upcoming"] & object }> {
  const places = await loadPlaces().catch(() => null);
  const choices = [GENERAL, ...(places?.countries ?? []).filter((c) => c.active).map((c) => c.key)];
  const plan = homePlan("OWNER");
  const out: Record<string, StoredNeeds> = {};
  const badges: Record<string, number> = {};
  const upcoming: DashSnapshot["upcoming"] & object = {};
  const one = async (opts: { country?: string; unplaced?: boolean }) => {
    const { canControl: _c, ...stored } = await computeNeeds(OWNER, plan, opts);
    out[needsKey(opts)] = JSON.parse(JSON.stringify(stored));
  };
  for (const country of choices) {
    await one({ country });
    badges[country] = await countWaiting(OWNER, country);
    upcoming[country] = (await loadHomeTasks(null, { country })).upcoming;
  }
  await one({ unplaced: true });
  return JSON.parse(JSON.stringify({ needs: out, badges, upcoming }));
}

/** The worker's step: makes the summary when the kept one is old. Never throws (a failed part is left out, and the screen reads it live). */
export async function refreshDashSnapshot(now = new Date()): Promise<void> {
  try {
    if (isDemo(process.env)) return;
    const row = await db.setting.findUnique({ where: { key: DASH_SNAPSHOT_KEY }, select: { value: true } });
    const kept = row?.value as Partial<DashSnapshot> | null | undefined;
    const keptAt = typeof kept?.at === "string" ? Date.parse(kept.at) : NaN;
    if (Number.isFinite(keptAt) && now.getTime() - keptAt >= 0 && now.getTime() - keptAt < DASH_SNAPSHOT_EVERY_MS && kept?.day === ammanKey(now)) return;
    const [compare, alerts, needs] = await Promise.all([loadCompare({ now }).catch(() => null), computedAlerts(now).catch(() => null), ownerNeeds().catch(() => null)]);
    // a half-made summary is not kept: the screen would have to read the missing half anyway
    if (!compare || !alerts) return;
    const value = JSON.parse(JSON.stringify({ at: now.toISOString(), day: ammanKey(now), compare, alerts, ...(needs ? { ...needs, needsAt: now.toISOString() } : {}) }));
    await db.setting.upsert({ where: { key: DASH_SNAPSHOT_KEY }, create: { key: DASH_SNAPSHOT_KEY, value }, update: { value } });
  } catch (e) {
    console.error("dash snapshot failed:", e instanceof Error ? e.message : e);
  }
}
