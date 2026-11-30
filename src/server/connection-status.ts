/**
 * The facts `connStatus` stands on (audit fix A2): for each connection row, its last «اختبر الربط» (the audit log), the last run of the jobs that call it
 * (skips left out) and when one of its values was last saved from the site. Read-only.
 */
import { connStatus, jobReason, ROW_JOBS, type ConnEvent, type ConnStatus } from "@/core/connection-status";
import { ROWS } from "@/core/connections";
import { omsErrorSentence } from "@/core/oms-error";
import { isLinked } from "@/core/readiness";
import { db } from "./db";

async function lastTest(row: string): Promise<ConnEvent | null> {
  const a = await db.auditLog.findFirst({ where: { action: "connection.test", targetId: row }, orderBy: { createdAt: "desc" }, select: { createdAt: true, after: true } });
  if (!a) return null;
  const after = (a.after ?? {}) as { ok?: unknown; message?: unknown };
  const ok = after.ok === true;
  return { ok, at: a.createdAt, reason: ok ? null : typeof after.message === "string" ? after.message : "آخر فحص فشل — اضغط «اختبر الربط» لتشوف السبب" };
}

/** The newest run of one job that really called the system: a failure, or a run that did not say «skipped». */
async function lastRun(row: string, job: string, title: string): Promise<ConnEvent | null> {
  const runs = await db.jobRun.findMany({ where: { job, status: { in: ["ok", "failed"] } }, orderBy: { startedAt: "desc" }, take: 48, select: { status: true, startedAt: true, finishedAt: true, stats: true, error: true } });
  for (const r of runs) {
    const stats = (r.stats ?? {}) as { skipped?: unknown; productsError?: unknown; costsRefused?: unknown; error?: unknown; partial?: unknown };
    if (r.status === "ok" && stats.skipped) continue;
    const at = r.finishedAt ?? r.startedAt;
    if (r.status === "failed") return { ok: false, at, reason: jobReason(row, r.error, title) };
    // the replies job ends «ok» even when the system refused it (it still holds the message campaigns): the row says what happened
    if (row === "replies" && typeof stats.error === "string") return { ok: false, at, reason: jobReason(row, stats.error, title) };
    if (row === "replies" && typeof stats.partial === "string") return { ok: true, partial: true, at, reason: stats.partial };
    if (typeof stats.productsError === "string") return { ok: false, at, reason: omsErrorSentence(stats.productsError) };
    if (typeof stats.costsRefused === "string") return { ok: true, partial: true, at, reason: omsErrorSentence(stats.costsRefused) };
    return { ok: true, at };
  }
  return null;
}

const linkedSafe = (key: string): boolean => {
  try {
    return isLinked(key);
  } catch {
    return false;
  }
};

/** The state of every row that has something to enter or to test; a row that cannot be read says nothing rather than «مربوط». */
export async function connectionStatuses(): Promise<Record<string, ConnStatus>> {
  const saved = await db.connectionSetting.findMany({ select: { name: true, updatedAt: true } });
  const out: Record<string, ConnStatus> = {};
  for (const row of ROWS) {
    if (row.kind === "info") continue;
    const names = new Set(row.fields.map((f) => f.name));
    const savedAt = saved.filter((s) => names.has(s.name)).reduce<Date | null>((max, s) => (!max || s.updatedAt > max ? s.updatedAt : max), null);
    const events = await Promise.all([lastTest(row.key), ...(ROW_JOBS[row.key] ?? []).map((job) => lastRun(row.key, job, row.title))]);
    out[row.key] = connStatus(linkedSafe(row.key), events, savedAt);
  }
  return out;
}
