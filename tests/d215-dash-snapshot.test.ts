import { describe, expect, it } from "vitest";
import { DASH_SNAPSHOT_MAX_AGE_MS, NEEDS_MAX_AGE_MS, needsKey, needsUsable, snapshotUsable } from "@/server/dash-snapshot";
import { forget, lastNumbersWrite } from "@/server/memo";
import { lastWriteOf, noteWrite, resetReadCache } from "@/server/read-cache";

const NOW = new Date("2026-12-05T10:00:00Z");
const day = "2026-12-05";
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe("D215 · the dashboard's summary made by the worker", () => {
  it("is served only while fresh, on its own Amman day, and when this process wrote nothing the numbers stand on since", () => {
    const fresh = { at: ago(30_000), day };
    expect(snapshotUsable(fresh, NOW, 0)).toBe(true);
    expect(snapshotUsable({ at: ago(DASH_SNAPSHOT_MAX_AGE_MS + 1), day }, NOW, 0)).toBe(false); // too old (worker down)
    expect(snapshotUsable({ at: ago(30_000), day: "2026-12-04" }, NOW, 0)).toBe(false); // another day: the window moved
    expect(snapshotUsable(fresh, NOW, NOW.getTime() - 1_000)).toBe(false); // a numbers write after it was made
    expect(snapshotUsable(fresh, NOW, NOW.getTime() - 60_000)).toBe(true); // a write before it was made
    expect(snapshotUsable(null, NOW, 0)).toBe(false);
    expect(snapshotUsable({ at: "nope", day }, NOW, 0)).toBe(false);
    expect(snapshotUsable({ at: new Date(NOW.getTime() + 5_000).toISOString(), day }, NOW, 0)).toBe(false); // from the future
  });

  it("the kept «what waits for him» lives 90 s and goes at once with a write to any table it stands on", () => {
    const s = { needsAt: ago(60_000), day };
    expect(needsUsable(s, NOW, 0)).toBe(true);
    expect(needsUsable({ needsAt: ago(NEEDS_MAX_AGE_MS + 1), day }, NOW, 0)).toBe(false);
    expect(needsUsable(s, NOW, NOW.getTime() - 1_000)).toBe(false);
    expect(needsUsable({ day }, NOW, 0)).toBe(false);
  });

  it("one key per country choice and «بلا بلد»", () => {
    expect(needsKey({ country: "SY" })).toBe("SY|0");
    expect(needsKey({ unplaced: true })).toBe("|1");
    expect(needsKey({ country: "all" })).not.toBe(needsKey({ country: "SY" }));
  });

  it("this process's writes are remembered per table (a read and an empty sweep are not writes)", () => {
    resetReadCache();
    const before = lastWriteOf(["Approval"]);
    noteWrite("findMany", [], "Approval");
    noteWrite("updateMany", { count: 0 }, "Approval");
    expect(lastWriteOf(["Approval"])).toBe(before);
    noteWrite("update", {}, "Approval");
    expect(lastWriteOf(["Approval"])).toBeGreaterThan(0);
    expect(lastWriteOf(["Handoff"])).toBe(0 + lastWriteOf(["Handoff"]));
    expect(lastWriteOf(["Approval", "Handoff"])).toBe(Math.max(lastWriteOf(["Approval"]), lastWriteOf(["Handoff"])));
  });

  it("a write the numbers stand on (forget «numbers:») is remembered", () => {
    const t0 = lastNumbersWrite();
    forget("numbers:");
    expect(lastNumbersWrite()).toBeGreaterThanOrEqual(t0);
    expect(lastNumbersWrite()).toBeGreaterThan(0);
  });

  it("the first screen reads the kept summary: header number, «الجاي اليوم», the needs and the four numbers; the worker makes them all", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (p: string) => readFileSync(p, "utf8");
    expect(read("src/app/(app)/layout.tsx")).toContain("countWaitingHome(");
    expect(read("src/app/(app)/layout.tsx")).not.toContain("countWaiting(");
    expect(read("src/components/home/home-sections.tsx")).toContain("readStoredUpcoming(");
    expect(read("src/components/home/home-sections.tsx")).toContain("loadHomeCompare(");
    expect(read("src/server/needs.ts")).toContain("readStoredNeeds(");
    const refresh = read("src/server/dash-refresh.ts");
    for (const part of ["badges", "upcoming", "needs", "compare", "alerts"]) expect(refresh).toContain(part);
    expect(read("worker/index.ts")).toContain("refreshDashSnapshot(");
  });
});
