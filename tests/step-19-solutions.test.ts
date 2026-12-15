import { describe, expect, it } from "vitest";
import { HARD_MAX_ORDERS, NEVER_FROM_HERE, SOLUTION_KINDS, parseRunAnswer, parseTryAnswer, solutionVerdict, type TryAnswer } from "@/core/oms-solutions";

const tried = (over: Partial<TryAnswer> = {}): TryAnswer => ({ kind: "move_orders", summaryRef: "sum_12", would_touch: 2, ...over });
const ready = { doorsReady: true };

describe("a solution on the order system", () => {
  it("runs only with ready doors, a try for the same kind, a count in the limit, and the owner's «لحاله»", () => {
    expect(solutionVerdict({ kind: "move_orders", tried: tried(), choice: { mode: "own" }, ...ready }).act).toBe("run");
    expect(solutionVerdict({ kind: "move_orders", tried: tried({ would_touch: 5 }), choice: { mode: "own_except", maxItems: 3 }, ...ready }).act).toBe("ask");
    expect(solutionVerdict({ kind: "move_orders", tried: tried({ would_touch: 3 }), choice: { mode: "own_except", maxItems: 3 }, ...ready }).act).toBe("run");
  });
  it("with no saved choice it is «بيقترح»: a card waits, nothing runs", () => {
    expect(solutionVerdict({ kind: "move_orders", tried: tried(), choice: null, ...ready }).act).toBe("ask");
    expect(solutionVerdict({ kind: "move_orders", tried: tried(), choice: { mode: "suggest" }, ...ready }).act).toBe("ask");
  });
  it("the doors not being there (or the execution not on the key) never runs anything, whatever the choice", () => {
    expect(solutionVerdict({ kind: "move_orders", tried: tried(), choice: { mode: "own" }, doorsReady: false }).act).toBe("ask");
  });
  it("no try, a try for another kind, or a try that touches nothing, never runs", () => {
    expect(solutionVerdict({ kind: "move_orders", tried: null, choice: { mode: "own" }, ...ready }).act).toBe("ask");
    expect(solutionVerdict({ kind: "move_orders", tried: tried({ kind: "release_deferred" }), choice: { mode: "own" }, ...ready }).act).toBe("refuse");
    expect(solutionVerdict({ kind: "move_orders", tried: tried({ would_touch: 0 }), choice: { mode: "own" }, ...ready }).act).toBe("refuse");
  });
  it("even «لحاله» has a hard ceiling", () => {
    expect(solutionVerdict({ kind: "move_orders", tried: tried({ would_touch: HARD_MAX_ORDERS + 1 }), choice: { mode: "own" }, ...ready }).act).toBe("ask");
  });
  it("money, creating, editing or cancelling an order and customer data are never run: a card for the owner, whatever the choice or the doors", () => {
    for (const k of NEVER_FROM_HERE) expect(solutionVerdict({ kind: k, tried: tried(), choice: { mode: "own" }, ...ready }).act).toBe("ask");
    expect(solutionVerdict({ kind: "wire_money_somewhere", tried: tried(), choice: { mode: "own" }, ...ready }).act).toBe("refuse");
  });
  it("every kind has words for the owner, and the three first kinds are the ones the plan names", () => {
    expect([...SOLUTION_KINDS]).toEqual(["move_orders", "return_no_answer", "release_deferred"]);
  });
});

describe("what the order system's doors answer", () => {
  it("the try answer is a kind, a summary number and a count, and nothing else is kept", () => {
    const r = parseTryAnswer({ kind: "move_orders", summaryRef: "sum_12", would_touch: 4, note: "ignored" });
    expect(r).toEqual({ ok: true, value: { kind: "move_orders", summaryRef: "sum_12", would_touch: 4 } });
  });
  it("an answer that carries customer data in any field is refused whole", () => {
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "s", would_touch: 1, customer_name: "x" }).ok).toBe(false);
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "s", would_touch: 1, phone: "1" }).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op1", touched: 1, address: "x" }).ok).toBe(false);
  });
  it("a bad count, kind or number is refused", () => {
    for (const bad of [null, [], { kind: "x", summaryRef: "s", would_touch: 1 }, { kind: "move_orders", summaryRef: "s s", would_touch: 1 }, { kind: "move_orders", summaryRef: "s", would_touch: -1 }, { kind: "move_orders", summaryRef: "s", would_touch: 1.5 }]) expect(parseTryAnswer(bad).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_9", touched: 3 })).toEqual({ ok: true, value: { operation: "op_9", touched: 3 } });
    expect(parseRunAnswer({ operation: "", touched: 3 }).ok).toBe(false);
  });
});
