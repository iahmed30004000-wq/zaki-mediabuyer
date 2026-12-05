import { db } from "./db";
import { loadOneTime } from "./one-time";
import { loadProofCount } from "./proof-count";
import { loadSpendCheck } from "./spend-check";

/**
 * D205 · the two heavy readings of `/api/health` (the one-time tasks, and the site's daily spend against Meta's: a `groupBy` over two weeks of insight rows) are made by the WORKER, not by every request:
 * it writes one row, and the health answer reads it. A request that used to cost 435 ms is the one `SELECT` again. The row says when it was made (`at`).
 */
export const HEALTH_FACTS_KEY = "health.facts";
const SPEND_EVERY_MS = 5 * 60_000;

export type HealthFacts = { at: string; spendAt: string | null; oneTime: unknown; spendCheck: unknown; proof: unknown };

/** Reads the row. Null when the worker has not written one yet (just after a deploy) or the read failed — the health answer never fails because of it. */
export async function readHealthFacts(): Promise<HealthFacts | null> {
  const row = await db.setting.findUnique({ where: { key: HEALTH_FACTS_KEY }, select: { value: true } }).catch(() => null);
  const v = row?.value as Partial<HealthFacts> | null | undefined;
  return v && typeof v === "object" && typeof v.at === "string" ? { at: v.at, spendAt: v.spendAt ?? null, oneTime: v.oneTime ?? null, spendCheck: v.spendCheck ?? null, proof: v.proof ?? null } : null;
}

/** The worker's step, every tick: the one-time tasks each time (they are what is watched while a rebuild runs), the spend check every five minutes (the previous one is kept in between). Never throws. */
export async function refreshHealthFacts(now = new Date()): Promise<void> {
  try {
    const before = await readHealthFacts();
    const spendOld = before?.spendAt ? now.getTime() - new Date(before.spendAt).getTime() > SPEND_EVERY_MS : true;
    const oneTime = await loadOneTime().catch(() => before?.oneTime ?? null);
    const proof = await loadProofCount(now).catch(() => before?.proof ?? null);
    const spendCheck = spendOld ? await loadSpendCheck({ now }).catch(() => before?.spendCheck ?? null) : before?.spendCheck ?? null;
    const value = { at: now.toISOString(), spendAt: spendOld ? now.toISOString() : before?.spendAt ?? null, oneTime, spendCheck, proof };
    const json = JSON.parse(JSON.stringify(value));
    await db.setting.upsert({ where: { key: HEALTH_FACTS_KEY }, create: { key: HEALTH_FACTS_KEY, value: json }, update: { value: json } });
  } catch (e) {
    console.error("health facts failed:", e instanceof Error ? e.message : e);
  }
}
