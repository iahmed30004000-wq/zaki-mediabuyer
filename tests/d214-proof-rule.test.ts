import { describe, expect, it } from "vitest";
import { PROOF_RULE, STEP_PROOF_LINE, missingProofIds, missingProofSentence } from "@/server/proof-rule";

describe("D214 · the proof rule (pure)", () => {
  const at = "2026-01-01T00:00:00Z";
  it("names only the steps of this call that are done and not confirmed, once each", () => {
    const states = { a: { status: "done", at, proof: "https://x/1" }, b: { status: "done", at }, c: { status: "done", at, inferred: true, note: "x" }, d: { status: "running", at } } as never;
    const ups = [{ id: "a", status: "done" }, { id: "b", status: "done" }, { id: "b", status: "done" }, { id: "c", status: "done" }, { id: "d", status: "running" }, { id: "e", status: "failed" }];
    expect(missingProofIds(ups, states)).toEqual(["b", "c"]);
    expect(missingProofIds([], states)).toEqual([]);
    expect(missingProofIds(ups, null)).toEqual(["a", "b", "c"]);
  });
  it("the words", () => {
    expect(missingProofSentence([])).toBe("");
    expect(missingProofSentence(["s1", "s3"])).toContain("ابعت هالخطوات مرة تانية مع proof: s1، s3");
    expect(PROOF_RULE).toContain("≤300");
    expect(PROOF_RULE).toContain("ما وصل تأكيد");
    expect(STEP_PROOF_LINE).toBe("لما تخلص: log_run node done مع proof.");
  });
});
