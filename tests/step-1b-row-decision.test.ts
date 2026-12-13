/**
 * v7 · 1-B — the decision is ON THE ROW. The compact buttons are only for a request whose whole content fits the row; a request that names an amount, carries numbers or an effect, or comes from a red step opens the full card
 * in place. The row never hides what a decision is about. And the task's choice of how long its request lives is accepted (or refused) by the task's PATCH.
 */
import { describe, expect, it } from "vitest";
import { ROW_WHY_MAX, attachDecisions, fitsRow, type RowDecision } from "@/core/row-decision";
import { WorkflowPatch } from "@/server/workflows";
import { APPROVAL_ENDS_AR } from "@/core/approval-end";

const base = { effect: null, numbers: undefined, preview: undefined, why: "نص قصير للفريق" };

describe("compact or full", () => {
  it("a short request with nothing else fits the row; a message or a post preview fits however long its reason is", () => {
    expect(fitsRow(base, false)).toBe(true);
    expect(fitsRow({ ...base, why: "ا".repeat(ROW_WHY_MAX + 1) }, false)).toBe(false);
    expect(fitsRow({ ...base, why: "ا".repeat(ROW_WHY_MAX + 1), preview: "نص الرسالة" }, false)).toBe(true);
  });
  it("an amount, numbers, an effect or a red step each open the full card — never the compact one", () => {
    expect(fitsRow({ ...base, effect: { moneyDeltaDaily: 10 } }, false)).toBe(false);
    expect(fitsRow({ ...base, effect: { text: "بيصرف أكتر" } }, false)).toBe(false);
    expect(fitsRow({ ...base, numbers: [{ label: "السقف", value: "x" }] }, false)).toBe(false);
    expect(fitsRow({ ...base, preview: "رسالة" }, true)).toBe(false);
  });
});

describe("the row carries its own decision", () => {
  const d = (id: string): RowDecision => ({ item: { id } as never, compact: true });
  const cards = [
    { jobKey: "a", state: "approval", id: "1" },
    { jobKey: "a", state: "fail", id: "2" },
    { jobKey: "b", state: "approval", id: "3" },
  ];
  it("only a card that waits on the decision gets it, and only its own task's", () => {
    const out = attachDecisions(cards, new Map([["a", d("x")]]));
    expect(out.map((c) => (c as { decision?: RowDecision }).decision?.item.id ?? null)).toEqual(["x", null, null]);
    expect(attachDecisions(cards, new Map())).toEqual(cards);
  });
});

describe("how long the task's request lives", () => {
  it("the task accepts day · next slot · never, and null (the default); anything else is refused", () => {
    for (const v of ["day", "next_slot", "never", null]) expect(WorkflowPatch.safeParse({ approvalEnds: v }).success, String(v)).toBe(true);
    expect(WorkflowPatch.safeParse({ approvalEnds: "forever" }).success).toBe(false);
    expect(Object.keys(APPROVAL_ENDS_AR)).toEqual(["default", "day", "next_slot", "never"]);
  });
});
