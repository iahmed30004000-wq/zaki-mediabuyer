/**
 * The owner's on/off switch for each clock job that has no task row (worker/index.ts): a switched-off job does not run and its run row says «مطفية من المالك»; an untouched job runs exactly as before; only the owner turns one; turning one on gives its slot back.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

type Row = { id: string; job: string; slot: string; status: string; startedAt: Date; finishedAt: Date | null; error: string | null; stats: unknown; attempt: number };
const rows: Row[] = [];
let seq = 0;
const stored: { value: unknown } = { value: undefined };
const audited: string[] = [];
const deleted: unknown[] = [];

vi.mock("@/server/db", () => ({
  db: {
    jobRun: {
      create: async ({ data }: { data: { job: string; slot: string; status: string } }) => {
        if (rows.some((r) => r.job === data.job && r.slot === data.slot)) throw new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "test" });
        const row: Row = { id: `r${++seq}`, ...data, startedAt: new Date(), finishedAt: null, error: null, stats: null, attempt: 1 };
        rows.push(row);
        return row;
      },
      findUnique: async ({ where }: { where: { job_slot: { job: string; slot: string } } }) => rows.find((r) => r.job === where.job_slot.job && r.slot === where.job_slot.slot) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => Object.assign(rows.find((r) => r.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
        const hit = rows.filter((r) => Object.entries(where).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v));
        for (const r of hit) Object.assign(r, data);
        return { count: hit.length };
      },
      deleteMany: async (a: { where: Record<string, unknown> }) => {
        deleted.push(a);
        const w = a.where as { id?: string; job?: string; status?: string; startedAt?: { gte: Date }; stats?: { path: string[]; equals: unknown } };
        const hit = rows.filter(
          (r) =>
            (w.id === undefined || r.id === w.id) &&
            (w.job === undefined || r.job === w.job) &&
            (w.status === undefined || r.status === w.status) &&
            (w.startedAt === undefined || r.startedAt >= w.startedAt.gte) &&
            (w.stats === undefined || (r.stats as Record<string, unknown> | null)?.[w.stats.path[0]!] === w.stats.equals),
        );
        for (const r of hit) rows.splice(rows.indexOf(r), 1);
        return { count: hit.length };
      },
    },
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void audited.push(action) }));
vi.mock("@/server/settings", () => ({
  getSetting: async () => stored.value ?? [],
  mutateSetting: async (_k: string, fn: (c: unknown) => Promise<{ value: unknown } | null>) => {
    const made = await fn(stored.value ?? []);
    if (!made) return null;
    stored.value = made.value;
    return { version: 1, value: made.value, result: null };
  },
}));

import { OFF_NOTE, WORKER_JOBS, WORKER_JOB_KEYS, parseJobsOff, withJob } from "@/core/worker-jobs";
import { refreshJobsOff, runOnce, setJobsOff } from "@/jobs/runner";
import { setWorkerJob, workerJobsView } from "@/server/worker-jobs";

beforeEach(() => {
  rows.length = 0;
  stored.value = undefined;
  audited.length = 0;
  deleted.length = 0;
  setJobsOff([]);
});

describe("pure: the list and the stored value", () => {
  it("every listed job is one the worker really runs by that name, and has plain words", () => {
    const worker = readFileSync("worker/index.ts", "utf8");
    for (const j of WORKER_JOBS) {
      expect(worker).toContain(`runOnce("${j.key}"`);
      expect(j.title.length).toBeGreaterThan(0);
      expect(j.line).not.toMatch(/cron|webhook|token|workflow|queue/i);
    }
  });
  it("nothing stored, or anything that is not a list of known keys, means nothing is off", () => {
    expect(parseJobsOff(undefined)).toEqual([]);
    expect(parseJobsOff(null)).toEqual([]);
    expect(parseJobsOff("bank.table")).toEqual([]);
    expect(parseJobsOff([1, {}, "db.backup", "rules", "meta.sync"])).toEqual([]);
    expect(parseJobsOff(["bank.table", "bank.table", "cards.morning", "nope"])).toEqual(["bank.table", "cards.morning"]);
  });
  it("the backup, the Meta pull, the rules and the safety jobs have no switch", () => {
    for (const k of ["db.backup", "meta.sync", "meta.final", "rules", "alerts.send", "capi.send", "oms.sync", "truth.compute"]) expect(WORKER_JOB_KEYS).not.toContain(k);
  });
  it("withJob adds on «off» and removes on «on», without doubling", () => {
    expect(withJob([], "bank.table", false)).toEqual(["bank.table"]);
    expect(withJob(["bank.table"], "bank.table", false)).toEqual(["bank.table"]);
    expect(withJob(["bank.table", "cards.morning"], "bank.table", true)).toEqual(["cards.morning"]);
  });
});

describe("the runner", () => {
  it("an untouched job runs as today", async () => {
    const fn = vi.fn(async () => ({ made: 3 }));
    const r = await runOnce("bank.table", "s1", fn, { retries: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ ok: true, stats: { made: 3 } });
    expect(rows[0]).toMatchObject({ job: "bank.table", status: "ok", stats: { made: 3 } });
  });
  it("a switched-off job does not run, and its run row says «مطفية من المالك»", async () => {
    setJobsOff(["bank.table"]);
    const fn = vi.fn(async () => ({ made: 3 }));
    const r = await runOnce("bank.table", "s1", fn, { retries: 2 });
    expect(fn).not.toHaveBeenCalled();
    expect(r?.ok).toBe(true);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ job: "bank.table", slot: "s1", status: "ok", stats: { skipped: OFF_NOTE } });
    expect(OFF_NOTE).toBe("مطفية من المالك");
  });
  it("a job that is off never runs again in the same slot, and the others still run", async () => {
    setJobsOff(["cards.morning"]);
    const off = vi.fn(async () => ({}));
    const on = vi.fn(async () => ({}));
    await runOnce("cards.morning", "d1", off, { retries: 2 });
    expect(await runOnce("cards.morning", "d1", off, { retries: 2 })).toBeNull();
    await runOnce("cards.evening", "d1", on, { retries: 2 });
    expect(off).not.toHaveBeenCalled();
    expect(on).toHaveBeenCalledTimes(1);
  });
  it("a slot that already ran before the switch is left as it was", async () => {
    const fn = vi.fn(async () => ({ made: 1 }));
    await runOnce("cards.morning", "d1", fn, { retries: 2 });
    setJobsOff(["cards.morning"]);
    expect(await runOnce("cards.morning", "d1", fn, { retries: 2 })).toBeNull();
    expect(rows[0]!.stats).toEqual({ made: 1 });
  });
});

describe("a job switched off after it had failed", () => {
  it("its failed slot is closed with the note, so what waits on it is not left waiting; nothing runs", async () => {
    const fn = vi.fn(async () => {
      throw new Error("boom");
    });
    await runOnce("video.pull", "d1:a", fn, { retries: 2 });
    expect(rows[0]).toMatchObject({ status: "failed", attempt: 1 });
    setJobsOff(["video.pull"]);
    fn.mockClear();
    expect(await runOnce("video.pull", "d1:a", fn, { retries: 2 })).toBeNull();
    expect(fn).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: "ok", error: null, stats: { skipped: OFF_NOTE, was: "boom" } });
  });
});

describe("a job the owner turned back on", () => {
  it("takes its slot back even when the worker wrote the note a moment after the web side cleared it, and runs now", async () => {
    setJobsOff(["cards.morning"]);
    const fn = vi.fn(async () => ({ made: 1 }));
    await runOnce("cards.morning", "d1", fn, { retries: 2 });
    expect(rows[0]!.stats).toEqual({ skipped: OFF_NOTE });
    setJobsOff([]);
    const r = await runOnce("cards.morning", "d1", fn, { retries: 2 });
    expect(r).toEqual({ ok: true, stats: { made: 1 } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "ok", stats: { made: 1 } });
  });
  it("a slot that really ran is never given back", async () => {
    const fn = vi.fn(async () => ({ made: 1 }));
    await runOnce("cards.morning", "d1", fn, { retries: 2 });
    expect(await runOnce("cards.morning", "d1", fn, { retries: 2 })).toBeNull();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("a switched-off job with its slot already written costs no extra write", async () => {
    setJobsOff(["bank.table"]);
    await runOnce("bank.table", "s1", async () => ({}));
    const before = deleted.length;
    expect(await runOnce("bank.table", "s1", async () => ({}))).toBeNull();
    expect(deleted.length).toBe(before);
  });
});

describe("the worker reads the setting every round, before any job", () => {
  it("a read that fails keeps the last round's answer; a good read replaces it", async () => {
    await refreshJobsOff(async () => ["bank.table"]);
    const fn = vi.fn(async () => ({}));
    await refreshJobsOff(async () => {
      throw new Error("db down");
    });
    await runOnce("bank.table", "s1", fn);
    expect(fn).not.toHaveBeenCalled();
    await refreshJobsOff(async () => []);
    await runOnce("bank.table", "s2", fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("source: the read comes before the first job", () => {
    const w = readFileSync("worker/index.ts", "utf8");
    const read = w.indexOf('await refreshJobsOff(() => getSetting("worker.jobs_off"))');
    expect(read).toBeGreaterThan(0);
    expect(read).toBeLessThan(w.indexOf('runOnce("jobs.chains"'));
    expect(readFileSync("src/server/settings.ts", "utf8")).toContain('"worker.jobs_off": [] as string[]');
  });
});

describe("the owner's door", () => {
  it("all on when nothing is stored; turning one off stores only its key and is logged", async () => {
    expect((await workerJobsView()).every((j) => j.on)).toBe(true);
    const v = await setWorkerJob("bank.table", false, "u1");
    expect(stored.value).toEqual(["bank.table"]);
    expect(v.find((j) => j.key === "bank.table")?.on).toBe(false);
    expect(v.filter((j) => !j.on)).toHaveLength(1);
    expect(audited).toContain("worker.job_switch");
    expect(deleted).toHaveLength(0);
  });
  it("turning it on takes it out of the list and gives back the slot the note took", async () => {
    await setWorkerJob("bank.table", false, "u1");
    const v = await setWorkerJob("bank.table", true, "u1");
    expect(stored.value).toEqual([]);
    expect(v.every((j) => j.on)).toBe(true);
    expect(deleted).toHaveLength(1);
    expect(JSON.stringify(deleted[0])).toContain(OFF_NOTE);
  });
  it("giving the slot back touches only that job's note from the last day, nothing else", async () => {
    const old = new Date(Date.now() - 2 * 86_400_000);
    const mk = (job: string, stats: unknown, startedAt = new Date(), status = "ok"): Row => ({ id: `x${++seq}`, job, slot: `s${seq}`, status, startedAt, finishedAt: null, error: null, stats, attempt: 1 });
    rows.push(mk("bank.table", { skipped: OFF_NOTE }), mk("bank.table", { skipped: OFF_NOTE }, old), mk("cards.morning", { skipped: OFF_NOTE }), mk("bank.table", { made: 3 }));
    await setWorkerJob("bank.table", false, "u1");
    await setWorkerJob("bank.table", true, "u1");
    expect(rows.map((r) => `${r.job}:${JSON.stringify(r.stats)}`).sort()).toEqual(
      ['bank.table:{"made":3}', `bank.table:{"skipped":"${OFF_NOTE}"}`, `cards.morning:{"skipped":"${OFF_NOTE}"}`].sort(),
    );
  });
  it("a job with no switch is refused", async () => {
    await expect(setWorkerJob("db.backup", false, "u1")).rejects.toMatchObject({ status: 400 });
    expect(stored.value).toBeUndefined();
  });
});
