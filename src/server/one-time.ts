import { ONE_TIME_JOBS, oneTimeRows, productLinksOf } from "@/core/one-time";
import { db } from "./db";

/** The one-time tasks of the worker and what the last Meta pull could not link, for `/api/health` (owner only). */
export async function loadOneTime() {
  const [rows, lastSync] = await Promise.all([
    db.jobRun.findMany({ where: { job: { in: [...ONE_TIME_JOBS] }, slot: "v1" }, select: { job: true, slot: true, status: true, attempt: true, startedAt: true, finishedAt: true, error: true, stats: true } }),
    db.jobRun.findFirst({ where: { job: { in: ["meta.sync", "meta.final", "meta.backfill"] }, status: "ok" }, orderBy: { finishedAt: "desc" }, select: { stats: true } }),
  ]);
  return { tasks: oneTimeRows(rows), productLinks: productLinksOf(lastSync?.stats) };
}
