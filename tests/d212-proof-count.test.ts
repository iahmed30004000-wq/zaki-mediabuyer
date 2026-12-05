import { describe, expect, it } from "vitest";
import { countProof } from "@/core/proof-count";

describe("D212 · the proof counter", () => {
  it("counts done steps green (a proof or a note) and grey (nothing to show or only guessed), per task", () => {
    const at = "2026-01-01T00:00:00Z";
    const runs = [
      { task: "a", nodeStates: { s1: { status: "done", at, proof: "https://x/1" }, s2: { status: "done", at }, s3: { status: "failed", at }, s4: { status: "done", at, inferred: true, note: "x" } } },
      { task: "a", nodeStates: { s1: { status: "done", at, note: "تمّ" } } },
      { task: "b", nodeStates: { s1: { status: "running", at } } },
    ];
    const c = countProof(runs);
    expect(c).toEqual({ windowHours: 24, green: 2, grey: 2, missed: 0, tasks: [{ task: "a", green: 2, grey: 2, missed: 0 }] });
  });
  it("junk node states are ignored, never thrown at", () => {
    expect(countProof([{ task: "a", nodeStates: null }, { task: "a", nodeStates: { x: null } }]).tasks).toEqual([]);
  });
});
