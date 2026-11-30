import { describe, expect, it } from "vitest";
import { chainIsLive, flowStep, justCompleted, motionOfLamp, motionOfPieceState, runChainClass, runPieceClass } from "@/components/ui/motion/run-motion";

describe("runPieceClass", () => {
  it("a calm piece wears nothing", () => {
    expect(runPieceClass("idle")).toBe("");
  });
  it("the running, the done and the failed each wear their own class", () => {
    expect(runPieceClass("running")).toContain("rm-running");
    expect(runPieceClass("done")).toContain("rm-done");
    expect(runPieceClass("failed")).toContain("rm-failed");
    expect(new Set([runPieceClass("running"), runPieceClass("done"), runPieceClass("failed")]).size).toBe(3);
  });
});

describe("the words of the run data", () => {
  it("a piece state becomes a motion only when it really runs, finished or stopped", () => {
    expect(motionOfPieceState("running")).toBe("running");
    expect(motionOfPieceState("done")).toBe("done");
    expect(motionOfPieceState("stopped")).toBe("failed");
    for (const calm of ["resting", "selected", "off", "waiting", undefined, "nonsense"]) expect(motionOfPieceState(calm)).toBe("idle");
  });
  it("a lamp becomes a motion the same way", () => {
    expect(motionOfLamp("run")).toBe("running");
    expect(motionOfLamp("done")).toBe("done");
    expect(motionOfLamp("fail")).toBe("failed");
    for (const calm of ["off", "wait", "missed", undefined]) expect(motionOfLamp(calm)).toBe("idle");
  });
});

describe("chainIsLive", () => {
  it("is live while a piece runs or waits for the owner", () => {
    expect(chainIsLive(["done", "running", "resting"])).toBe(true);
    expect(chainIsLive(["done", "waiting"])).toBe(true);
    expect(chainIsLive(["done", "run"])).toBe(true);
  });
  it("is calm when it is finished, stopped, untouched or empty", () => {
    expect(chainIsLive(["done", "done"])).toBe(false);
    expect(chainIsLive(["done", "stopped", "resting"])).toBe(false);
    expect(chainIsLive([])).toBe(false);
    expect(runChainClass(false)).not.toContain("rm-live");
    expect(runChainClass(true)).toContain("rm-live");
  });
});

describe("justCompleted", () => {
  it("flips nothing on the first render", () => {
    expect(justCompleted(null, { a: "done", b: "running" })).toEqual([]);
    expect(justCompleted(undefined, { a: "done" })).toEqual([]);
  });
  it("finds the pieces that turned done since the render before", () => {
    expect(justCompleted({ a: "done", b: "running", c: "resting" }, { a: "done", b: "done", c: "running" })).toEqual(["b"]);
  });
  it("a piece that was already done stays quiet, and so does one that stopped or went back", () => {
    expect(justCompleted({ a: "done" }, { a: "done" })).toEqual([]);
    expect(justCompleted({ a: "running" }, { a: "stopped" })).toEqual([]);
    expect(justCompleted({ a: "done" }, { a: "resting" })).toEqual([]);
  });
  it("counts a piece that is new to the map and arrives done", () => {
    expect(justCompleted({ a: "done" }, { a: "done", b: "done" })).toEqual(["b"]);
  });
});

describe("flowStep", () => {
  it("walks 0..5 and wraps, and is 0 for nonsense", () => {
    expect([0, 1, 5, 6, 7].map(flowStep)).toEqual([0, 1, 5, 0, 1]);
    expect(flowStep(-3)).toBe(0);
    expect(flowStep(Number.NaN)).toBe(0);
  });
});
