import { ammanKey } from "@/core/dates";
import { isDemo } from "@/core/readiness";
import type { TodayAlert } from "@/core/today";
import { loadCompare, type CompareData } from "@/lib/compare-view";
import { cache } from "react";
import { computedAlerts, loadToday, storedAlerts } from "@/lib/today-view";
import { forViewer } from "./redact";
import { db } from "./db";
import { lastNumbersWrite } from "./memo";
import { lastWriteOf } from "./read-cache";
import type { Needs } from "./needs";
import type { HomeTasks } from "@/lib/tasks-view";
import { countWaiting } from "@/lib/inbox-count";
import type { Caller } from "./auth";

/**
 * D215 · THE DASHBOARD'S DAILY SUMMARY, made by the worker and only READ by the first screen (the way `/api/health` reads the spend check, D205). The four numbers («وين كنا وكيف صرنا»: the week against the week before, the readiness rows) and
 * the alerts the code computes from the spend, the orders, the stock and the rules used to be worked out by every first request of the home: ~25 queries over two months of spend, the orders and the whole ad tree (1.2 s and 3 s of the
 * database on the live site). Now the worker works them out once a minute and writes ONE row; the request reads that row (one question), and only the alerts the jobs raised on their own (`Alert`) are read live, so a «قريت» shows at once.
 * It is served only while it is fresh (5 minutes), only on the Amman day it was made on, and not after this process wrote something the numbers stand on (a setting, a product's economics, a day Claude pushed: `forget("numbers:")`) — in
 * any of those cases the screen reads as it always did. Nothing here decides a number: it keeps what `loadCompare` and the alert rules already computed.
 */
/** what the numbers section of the home draws: the six tiles, the card for when none has a number, and what is missing */
export type HomeCompare = Pick<CompareData, "tiles" | "allMissing" | "readiness" | "unlinked">;
export const homeKey = (market: string | null | undefined): string => market || "all";
export const homeOf = (c: CompareData): HomeCompare => ({ tiles: c.tiles, allMissing: c.allMissing, readiness: c.readiness, ...(c.unlinked ? { unlinked: c.unlinked } : {}) });

export const DASH_SNAPSHOT_KEY = "dash.snapshot";
export const DASH_SNAPSHOT_MAX_AGE_MS = 5 * 60_000;
/** the worker makes a new one when the kept one is older than this (it ticks every minute) */
export const DASH_SNAPSHOT_EVERY_MS = 55_000;

export interface DashSnapshot {
  /** ISO — when the reading began */
  at: string;
  /** the Amman day it stands on */
  day: string;
  /** D217: the home's tiles per market («all» = عام, or a market code: SY · JO…) — what `NumbersSection` draws, nothing more */
  home: Record<string, HomeCompare>;
  /** the computed alerts (not the stored ones) */
  alerts: TodayAlert[];
  /** what waits for the OWNER (decisions, runs that stopped, alerts, shut accounts), per country choice and «بلا بلد» — see `needsKey` */
  needs?: Record<string, StoredNeeds>;
  /** the red number beside «بانتظارك», per country choice — read with the `needs` */
  badges?: Record<string, number>;
  /** «الجاي اليوم» (the moments still to come), per country choice — read with the `needs` */
  upcoming?: Record<string, HomeTasks["upcoming"]>;
  /** when the `needs` (and the red numbers and the moments) were read: they are kept for a shorter time than the numbers */
  needsAt?: string;
}

/** what the owner's «بانتظار قرارك» and attention bar stand on, without the per-request part (`canControl`) */
export type StoredNeeds = Omit<Needs, "canControl">;

export const needsKey = (o: { country?: string | null; unplaced?: boolean }): string => `${o.country ?? ""}|${o.unplaced ? 1 : 0}`;

/** the tables a thing that waits for him stands on: a write this process makes to any of them drops the kept `needs` at once (a worker's change waits for the next summary) */
export const NEEDS_MODELS = ["Approval", "ChangeSet", "Handoff", "StandingOrder", "Workflow", "WorkflowRun", "Task", "Alert", "AdAccount", "Country", "Actor"] as const;
export const NEEDS_MAX_AGE_MS = 90_000;

/** Are the kept `needs` good for this moment? Pure. */
export function needsUsable(s: Pick<DashSnapshot, "needsAt" | "day"> | null | undefined, now: Date, lastWriteMs: number): boolean {
  if (!s || typeof s.needsAt !== "string" || s.day !== ammanKey(now)) return false;
  const at = Date.parse(s.needsAt);
  return Number.isFinite(at) && now.getTime() - at >= 0 && now.getTime() - at < NEEDS_MAX_AGE_MS && lastWriteMs <= at;
}

/** What waits for the owner under this country choice, from the kept summary; null when there is none good (read live). */
export async function readStoredNeeds(opts: { country?: string | null; unplaced?: boolean }, now = new Date()): Promise<StoredNeeds | null> {
  const snap = await readDashSnapshot(now);
  if (!snap?.needs || !needsUsable(snap, now, lastWriteOf(NEEDS_MODELS))) return null;
  return snap.needs[needsKey(opts)] ?? null;
}

/** The OWNER's red number for this country choice, from the kept summary; null when there is none good. */
export async function readStoredBadge(country: string, now = new Date()): Promise<number | null> {
  const snap = await readDashSnapshot(now);
  if (!snap?.badges || !needsUsable(snap, now, lastWriteOf(NEEDS_MODELS))) return null;
  const n = snap.badges[country];
  return typeof n === "number" ? n : null;
}

/** «الجاي اليوم» for the OWNER under this country choice, from the kept summary; null when there is none good. */
export async function readStoredUpcoming(country: string, now = new Date()): Promise<HomeTasks["upcoming"] | null> {
  const snap = await readDashSnapshot(now);
  if (!snap?.upcoming || !needsUsable(snap, now, lastWriteOf(NEEDS_MODELS))) return null;
  return snap.upcoming[country] ?? null;
}

/** The red number of the header: the owner's comes from the kept summary while it is good, everybody else's (and the owner's without one) is counted now. */
export async function countWaitingHome(me: Caller, country: string): Promise<number> {
  if (me.role === "OWNER" && !me.demo) {
    const kept = await readStoredBadge(country);
    if (kept !== null) return kept;
  }
  return countWaiting(me, country);
}

/** Is a kept summary good for this moment? Pure: fresh enough, same Amman day, and nothing written by this process since it was made. */
export function snapshotUsable(s: Pick<DashSnapshot, "at" | "day"> | null | undefined, now: Date, lastWriteMs: number): boolean {
  if (!s || typeof s.at !== "string" || typeof s.day !== "string") return false;
  const at = Date.parse(s.at);
  if (!Number.isFinite(at)) return false;
  return now.getTime() - at >= 0 && now.getTime() - at < DASH_SNAPSHOT_MAX_AGE_MS && s.day === ammanKey(now) && lastWriteMs <= at;
}

/** The kept summary when it is usable, else null (the caller reads live). Never throws. */
export async function readDashSnapshot(now: Date): Promise<DashSnapshot | null> {
  return snapshotOfRequest(Math.floor(now.getTime() / 1000));
}

/** One read of the kept summary per request (the home asks for it three times: the status bar twice, «اليوم بعد» once). The key is the second, so a later call in the same request reads the same row. */
const snapshotOfRequest = cache(async (sec: number): Promise<DashSnapshot | null> => {
  const now = new Date(sec * 1000);
  if (isDemo(process.env)) return null;
  const row = await db.setting.findUnique({ where: { key: DASH_SNAPSHOT_KEY }, select: { value: true } }).catch(() => null);
  const v = row?.value as DashSnapshot | null | undefined;
  if (!v || typeof v !== "object" || !Array.isArray(v.alerts) || !snapshotUsable(v, now, lastNumbersWrite())) return null;
  return v;
});

/**
 * The alerts of the home: the kept summary's computed ones plus the stored ones read live, with the money stripped for a role without `money.view` (as `loadToday` does); with no usable summary, read as before. Once per request.
 */
export const loadHomeAlerts = cache(async (): Promise<TodayAlert[]> => {
  const now = new Date();
  const snap = await readDashSnapshot(now);
  if (!snap) return (await loadToday()).alerts;
  return (await forViewer({ alerts: [...snap.alerts, ...(await storedAlerts(now))] })).alerts;
});

/** The home's tiles for the chosen market (null = عام): the kept summary, else read now. */
export async function loadHomeCompare(market: string | null = null, now = new Date()): Promise<HomeCompare> {
  const snap = await readDashSnapshot(now);
  const kept = snap?.home?.[homeKey(market)];
  return kept ?? homeOf(await loadCompare({ now, ...(market ? { market } : {}) }));
}
