/**
 * D227 · a task that is switched off has no «فاتت»: the missed run the watchdog wrote while it was on stays history, and «بدها انتباه» does not count it.
 */
import { describe, expect, it } from "vitest";
import { dayLine, missedMoments, workdayOf, type LineJob, type LineRun } from "@/core/timeline";

const bounds = workdayOf("2026-11-22");
const now = new Date("2026-11-22T09:00:00Z");
const job: LineJob = { key: "refill", name: "تعبئة قوائم الاسترجاع", schedule: "0 * * * *", enabled: true };
const missedRun: LineRun = { id: "m1", jobKey: "refill", startedAt: "2026-11-22T07:00:00.000Z", status: "missed", trigger: "schedule", scheduledFor: "2026-11-22T07:00:00.000Z" };

describe("a switched-off task is not «فاتت»", () => {
  it("on: its missed run is a missed moment", () => {
    expect(missedMoments([job], [missedRun], bounds, now).some((m) => m.jobKey === "refill")).toBe(true);
  });
  it("off: the same missed run is no moment to act on (it stays on the day line as history)", () => {
    expect(missedMoments([{ ...job, enabled: false }], [missedRun], bounds, now)).toEqual([]);
    expect(dayLine([{ ...job, enabled: false }], [missedRun], bounds, now).dots.some((d) => d.runId === "m1")).toBe(true);
  });
  it("muted: the same", () => {
    expect(missedMoments([{ ...job, muted: true }], [missedRun], bounds, now)).toEqual([]);
  });
  it("off, a run that really ran stays on the day line", () => {
    const ok: LineRun = { ...missedRun, id: "o1", status: "ok" };
    expect(dayLine([{ ...job, enabled: false }], [ok], bounds, now).dots.some((d) => d.runId === "o1")).toBe(true);
  });
});
