/** D204 · what a failed attempt says is not lost. The database is a small in-memory JobRun table (as in runner-retry). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

type Row = { id: string; job: string; slot: string; status: string; startedAt: Date; finishedAt: Date | null; error: string | null; stats: unknown; attempt: number };
const rows: Row[] = [];
let seq = 0;

const matches = (r: Row, w: Record<string, unknown>) => Object.entries(w).every(([k, v]) => (v && typeof v === "object" && "lt" in (v as object) ? (r as unknown as Record<string, Date>)[k]! < (v as { lt: Date }).lt : (r as unknown as Record<string, unknown>)[k] === v));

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
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> & { attempt?: number } }) => {
        const hit = rows.filter((r) => matches(r, where));
        for (const r of hit) Object.assign(r, data);
        return { count: hit.length };
      },
    },
  },
}));

import { JobFailure, runOnce } from "@/jobs/runner";

beforeEach(() => {
  rows.length = 0;
});


describe("D204 · what a failed attempt says is not lost", () => {
  it("the error stays on the row while the next attempt runs, a run that ends ok clears it, and a failure may keep its stats", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new JobFailure("act_7 — ما انسحبت أيام 2026-11-22", { failed: [{ account: "act_7" }] })).mockResolvedValue({ done: 1 });
    await runOnce("rb", "v2", fn, { retries: 3 });
    expect(rows[0]).toMatchObject({ status: "failed", error: expect.stringContaining("act_7"), stats: { failed: [{ account: "act_7" }] } });
    let during: Row | undefined;
    await runOnce("rb", "v2", async () => {
      during = { ...rows[0]! };
      return { done: 1 };
    }, { retries: 3 });
    expect(during).toMatchObject({ status: "running", attempt: 2, error: expect.stringContaining("act_7") });
    expect(rows[0]).toMatchObject({ status: "ok", error: null, stats: { done: 1 } });
  });
});
