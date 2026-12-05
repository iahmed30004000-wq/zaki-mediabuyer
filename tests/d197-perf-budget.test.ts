/**
 * D197 · THE SPEED BUDGET, held for good. The fixture is the real task list (47 jobs from `get_jobs`, the every-30-minutes ones included) plus an every-5-minutes, a weekdays, a window and a one-off job, and 287 runs over two days.
 * `perf-snapshot.json` is what the code answered BEFORE the speed-up (it took 4 s for the table and 9 s for «now»): the new code must answer the same, to the letter, inside the budget.
 */
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/perf-fixture.json";
import snapshot from "./fixtures/perf-snapshot.json";
import { buildRunTable, digestRows, tableWindow } from "@/core/run-table";
import { buildDayBoard, buildNow } from "@/core/tasks-view";
import { workdayBounds } from "@/core/timeline";

const JOBS = fixture.jobs as never[];
const RUNS = fixture.runs as never[];
const BUDGET_MS = 300;
const DASHBOARD_MS = 1500;
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const timed = <T,>(f: () => T): { out: T; ms: number } => {
  const t = performance.now();
  const out = f();
  return { out, ms: performance.now() - t };
};

describe("the fixture is the real shape", () => {
  it("has 47+ jobs, an every-30 and an every-5 schedule, and 164+ runs", () => {
    expect(JOBS.length).toBeGreaterThanOrEqual(47);
    const schedules = (fixture.jobs as { schedule: string | null }[]).map((j) => j.schedule ?? "");
    expect(schedules.some((s) => s.startsWith("*/30"))).toBe(true);
    expect(schedules.some((s) => s.startsWith("*/5 "))).toBe(true);
    expect(RUNS.length).toBeGreaterThanOrEqual(164);
  });
});

for (const n of fixture.nows) {
  describe(`at ${n}`, () => {
    const now = new Date(n);
    const old = (snapshot as Record<string, { table: unknown; now: unknown; board: unknown }>)[n]!;

    it(`buildRunTable: under ${BUDGET_MS} ms, and the same rows`, () => {
      const { out, ms } = timed(() => buildRunTable({ jobs: JOBS, runs: RUNS, window: tableWindow({}, now), now, names: {} } as never));
      expect(ms).toBeLessThan(BUDGET_MS);
      expect(plain(out)).toEqual(old.table);
    });

    it(`buildNow: under ${BUDGET_MS} ms, and the same answer`, () => {
      const { out, ms } = timed(() => buildNow({ jobs: JOBS, runs: RUNS, tasks: [], names: {}, now } as never));
      expect(ms).toBeLessThan(BUDGET_MS);
      expect(plain(out)).toEqual(old.now);
    });

    it(`buildDayBoard: under ${BUDGET_MS} ms, and the same board`, () => {
      const { out, ms } = timed(() => buildDayBoard({ jobs: JOBS, runs: RUNS, bounds: workdayBounds(now), now, names: {} } as never));
      expect(ms).toBeLessThan(BUDGET_MS);
      expect(plain(out)).toEqual(old.board);
    });

    it(`everything the dashboard computes for the tasks: under ${DASHBOARD_MS} ms`, () => {
      const { ms } = timed(() => {
        const table = buildRunTable({ jobs: JOBS, runs: RUNS, window: tableWindow({}, now), now, names: {} } as never);
        digestRows(table);
        buildNow({ jobs: JOBS, runs: RUNS, tasks: [], names: {}, now } as never);
        buildDayBoard({ jobs: JOBS, runs: RUNS, bounds: workdayBounds(now), now, names: {} } as never);
      });
      expect(ms).toBeLessThan(DASHBOARD_MS);
    });
  });
}
