/**
 * The owner's on/off switches of the site's own clock jobs (src/core/worker-jobs.ts), server side. The worker reads the setting every round; this is the only door that writes it.
 */
import { OFF_NOTE, parseJobsOff, WORKER_JOBS, WORKER_JOB_KEYS, withJob } from "@/core/worker-jobs";
import { audit } from "./audit";
import { db } from "./db";
import { HttpError } from "./auth";
import { getSetting, mutateSetting } from "./settings";

export interface WorkerJobView {
  key: string;
  title: string;
  line: string;
  on: boolean;
}

export async function workerJobsView(): Promise<WorkerJobView[]> {
  const off = parseJobsOff(await getSetting("worker.jobs_off").catch(() => null));
  return WORKER_JOBS.map((j) => ({ ...j, on: !off.includes(j.key) }));
}

/** Turns one job on or off. Turning it on gives back the slot the «مطفية» note took in the last day, so it runs at its next turn instead of waiting for its next slot. */
export async function setWorkerJob(key: string, on: boolean, userId: string): Promise<WorkerJobView[]> {
  if (!WORKER_JOB_KEYS.includes(key)) throw new HttpError(400, "هاي المهمة ما إلها مفتاح");
  const done = await mutateSetting(
    "worker.jobs_off",
    async (current) => {
      const before = parseJobsOff(current);
      const next = withJob(before, key, on);
      if (Array.isArray(current) && next.length === before.length && next.every((k) => before.includes(k))) return null; // a stored value that is not a list is rewritten (it holds the worker back)
      return { value: next, result: null };
    },
    userId,
  );
  if (done) {
    await audit({ type: "user", id: userId }, "worker.job_switch", { type: "setting", id: "worker.jobs_off" }, { before: { key, on: !on }, after: { key, on } });
  }
  if (on) {
    await db.jobRun.deleteMany({ where: { job: key, status: "ok", startedAt: { gte: new Date(Date.now() - 86_400_000) }, stats: { path: ["skipped"], equals: OFF_NOTE } } });
  }
  return workerJobsView();
}
