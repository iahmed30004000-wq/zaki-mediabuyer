import { describe, expect, it } from "vitest";
import { runtimeLine, runtimeProblems, type RuntimeSample } from "@/core/runtime-watch";

const ok: RuntimeSample = { at: "2026-12-05T00:00:00.000Z", loopP99Ms: 12, loopMaxMs: 40, rssMb: 380, heapMb: 120, dbPingMs: 4 };
describe("what the process says about itself (D194)", () => {
  it("a healthy reading has nothing to say", () => {
    expect(runtimeProblems(ok)).toEqual([]);
  });
  it("a late event loop, a fat process and a slow or silent database are each said", () => {
    expect(runtimeProblems({ ...ok, loopP99Ms: 900, loopMaxMs: 6000 })[0]).toContain("المعالج مشغول");
    expect(runtimeProblems({ ...ok, rssMb: 2200 })[0]).toContain("ذاكرة");
    expect(runtimeProblems({ ...ok, dbPingMs: 2500 })[0]).toContain("بطيئة");
    expect(runtimeProblems({ ...ok, dbPingMs: null })[0]).toContain("ما جاوبت");
  });
  it("the log line is one line of numbers only", () => {
    const line = runtimeLine(ok);
    expect(line.startsWith("[runtime] {")).toBe(true);
    expect(line).not.toContain("\n");
  });
});
