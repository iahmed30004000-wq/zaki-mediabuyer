/**
 * T6 · B1 (D155): «X واقفة — بانتظار حدا من 31 دقيقة» came twice in the same minute. A run is told once per kind, and a «واقفة» once per slot of the job: the guard
 * row (`RunAlert`, unique per run and kind, and per job slot and kind) is written before the notice, so two evaluations at the same moment — two passes of the clock,
 * two workers, two runs of the same slot logged under different refs — make ONE notice. The database is the in-memory stand-in (tests/helpers/fake-db.ts); the real one
 * was used by hand for the same race: eight inserts at once of one run → one wins, three runs of one slot → one wins.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { runAlertGuard, ONCE_PER_SLOT } from "@/core/events";
import { WATCHDOG_SINCE_KEY } from "@/core/health";
import { runWatchdog } from "@/jobs/watchdog";
import { emit } from "@/server/events";

type Rows = Record<string, any>[];
const rows = (name: "workflowRun" | "notification" | "runAlert"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const Z = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 2, hh, mm));
const SLOT = Z(16, 0);
const base = { jobKey: "recovery-lists", jobName: "recovery-lists", scheduledFor: SLOT, who: "Claude الرئيسي" };

describe("one alert per run and kind — and one «واقفة» per slot", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.lock.held = false;
  });

  it("the guard is pure: the run and the kind, and the slot (to the minute) only for «واقفة»", () => {
    expect(ONCE_PER_SLOT).toEqual(["run.stuck"]);
    expect(runAlertGuard({ kind: "run.stuck", runId: "r1", jobKey: "j", scheduledFor: new Date("2026-12-02T16:00:41.000Z") })).toEqual({ kind: "run.stuck", runId: "r1", jobKey: "j", slot: "2026-12-02T16:00" });
    expect(runAlertGuard({ kind: "run.stuck", runId: "r1", jobKey: "j", scheduledFor: null }).slot).toBeNull();
    expect(runAlertGuard({ kind: "run.failed", runId: "r1", jobKey: "j", scheduledFor: SLOT }).slot).toBeNull();
  });

  it("two evaluations of the same run at the same moment make one notice", async () => {
    const facts = { kind: "run.stuck" as const, runId: "run-1", minutes: 31, ...base };
    const out = await Promise.all([emit(facts, null), emit(facts, null), emit(facts, null)]);
    expect(out.filter((r) => r.written)).toHaveLength(1);
    expect(rows("notification")).toHaveLength(1);
    expect(rows("runAlert")).toHaveLength(1);
    expect(rows("notification")[0]!.title).toContain("واقفة");
  });

  it("two runs of the same slot (logged under different refs) are told once, both at 31 minutes", async () => {
    const out = await Promise.all([
      emit({ kind: "run.stuck", runId: "run-a", minutes: 31, ...base }, null),
      emit({ kind: "run.stuck", runId: "run-b", minutes: 31, ...base }, null),
    ]);
    expect(out.filter((r) => r.written)).toHaveLength(1);
    expect(out.filter((r) => r.skipped === "exists")).toHaveLength(1);
    expect(rows("notification")).toHaveLength(1);
  });

  it("the same through the clock: two passes at once over two waiting runs of one slot say it once", async () => {
    await h.db.setting.create({ data: { key: WATCHDOG_SINCE_KEY, value: { at: new Date(Date.UTC(2026, 10, 1)).toISOString() } } });
    const wf = await h.db.workflow.create({ data: { ...jobRow("recovery-lists", ["read", "judge"]), schedule: null, createdAt: new Date(Date.UTC(2026, 10, 1)) } });
    for (const ref of ["a-1", "a-2"]) {
      const r = await h.db.workflowRun.create({ data: { workflowId: wf.id, ref, status: "waiting", startedAt: Z(16, 0), scheduledFor: SLOT, nodeStates: {} } });
      rows("workflowRun").find((x) => x.id === r.id)!.updatedAt = Z(16, 0);
    }
    const [p1, p2] = await Promise.all([runWatchdog(Z(16, 31)), runWatchdog(Z(16, 31))]);
    expect((p1.applied.stuck ?? 0) + (p2.applied.stuck ?? 0)).toBe(1);
    expect(rows("notification").filter((n) => n.kind === "run.stuck")).toHaveLength(1);
    // and the passes after are quiet
    await runWatchdog(Z(16, 32));
    expect(rows("notification").filter((n) => n.kind === "run.stuck")).toHaveLength(1);
  });

  it("a different slot of the same job is its own alert, and so is another job at the same time", async () => {
    await emit({ kind: "run.stuck", runId: "r1", minutes: 31, ...base }, null);
    await emit({ kind: "run.stuck", runId: "r2", minutes: 31, ...base, scheduledFor: Z(17, 0) }, null);
    await emit({ kind: "run.stuck", runId: "r3", minutes: 31, ...base, jobKey: "other", jobName: "other" }, null);
    expect(rows("notification")).toHaveLength(3);
  });

  it("a run with no slot is told once by its own id, and a failed retry of the same slot is still news", async () => {
    const noSlot = { kind: "run.stuck" as const, runId: "m1", minutes: 40, ...base, scheduledFor: null };
    const [a, b] = await Promise.all([emit(noSlot, null), emit(noSlot, null)]);
    expect([a.written, b.written].filter(Boolean)).toHaveLength(1);
    await emit({ kind: "run.failed", runId: "f1", ...base }, null);
    await emit({ kind: "run.failed", runId: "f2", ...base }, null);
    expect(rows("notification").filter((n) => n.kind === "run.failed")).toHaveLength(2);
  });

  it("a notice removed by hand is written back once for the same run (a pass that died half-way heals), and no more", async () => {
    const facts = { kind: "run.stuck" as const, runId: "run-9", minutes: 31, ...base };
    await emit(facts, null);
    rows("notification").length = 0;
    const again = await emit(facts, null);
    expect(again.written).toBe(true);
    expect(rows("notification")).toHaveLength(1);
    expect((await emit(facts, null)).written).toBe(false);
  });

  it("a notice that could not be written leaves no guard: the next pass tells it", async () => {
    const orig = h.db.notification.create;
    h.db.notification.create = vi.fn(async () => {
      throw new Error("db down");
    }) as typeof orig;
    const facts = { kind: "run.stuck" as const, runId: "run-7", minutes: 31, ...base };
    expect((await emit(facts, null)).skipped).toBe("failed");
    expect(rows("runAlert")).toHaveLength(0);
    h.db.notification.create = orig;
    expect((await emit(facts, null)).written).toBe(true);
    expect(rows("notification")).toHaveLength(1);
  });
});
