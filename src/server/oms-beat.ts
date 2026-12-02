/**
 * The OMS pull's heartbeat, read (T4 · D141): the `oms.sync` rows, the worker's own heartbeat and when the link was last saved → `omsHeartbeat` (src/core/oms-heartbeat.ts). Read-only; the OMS is never called from here.
 */
import { tickTime, WORKER_ERROR_KEY, WORKER_TICK_KEY } from "@/core/health";
import { omsHeartbeat, type OmsBeat } from "@/core/oms-heartbeat";
import { db } from "./db";
import { omsLinked } from "./env";
import { getSetting } from "./settings";

export interface OmsBeatView {
  state: OmsBeat["state"];
  say: string;
  why: string;
  lastSync: string | null;
  lastAttempt: string | null;
  next: string | null;
  failures: number;
}

export async function loadOmsBeat(now = new Date()): Promise<OmsBeatView> {
  const [runs, tick, err, linkedIso] = await Promise.all([
    db.jobRun.findMany({ where: { job: "oms.sync" }, orderBy: { startedAt: "desc" }, take: 48, select: { status: true, startedAt: true, finishedAt: true, stats: true, error: true } }),
    db.setting.findUnique({ where: { key: WORKER_TICK_KEY }, select: { value: true } }),
    db.setting.findUnique({ where: { key: WORKER_ERROR_KEY }, select: { value: true } }),
    getSetting("oms.linkedAt").catch(() => null),
  ]);
  const linkedAt = linkedIso ? new Date(linkedIso) : null;
  const b = omsHeartbeat({ linked: omsLinked(), runs, linkedAt: linkedAt && !Number.isNaN(linkedAt.getTime()) ? linkedAt : null, workerTick: tickTime(tick?.value), workerError: errorOf(err?.value), now });
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  return { state: b.state, say: b.say, why: b.why, lastSync: iso(b.lastSync), lastAttempt: iso(b.lastAttempt), next: iso(b.next), failures: b.failures };
}

function errorOf(v: unknown): { at: Date; say: string } | null {
  const at = tickTime(v);
  const say = (v as { say?: unknown } | null)?.say;
  return at && typeof say === "string" ? { at, say } : null;
}
