import { describe, expect, it } from "vitest";
import { MAX_ITEMS_LIMIT } from "@/core/who-executes";
import { HARD_MAX_ORDERS, NEVER_FROM_HERE, SOLUTION_KINDS, TRY_MAX_AGE_MS, parseRunAnswer, parseTryAnswer, solutionVerdict, type SolutionChoice, type TryAnswer } from "@/core/oms-solutions";

const NOW = 1_800_000_000_000;
const tried = (over: Partial<TryAnswer> = {}): TryAnswer => ({ kind: "move_orders", summaryRef: "sum_12", would_touch: 2, ...over });
const ask = (over: Record<string, unknown> = {}) => solutionVerdict({ kind: "move_orders", tried: tried(), triedAtMs: NOW - 1000, nowMs: NOW, choice: { mode: "own" }, doorsReady: true, ...over } as never);

describe("a solution on the order system", () => {
  it("runs only with ready doors, a fresh try for the same kind, a count in the limit, and the owner's «لحاله» — and carries the count as its ceiling", () => {
    expect(ask()).toMatchObject({ act: "run", ceiling: 2 });
    expect(ask({ tried: tried({ would_touch: 5 }), choice: { mode: "own_except", maxItems: 3 } }).act).toBe("ask");
    expect(ask({ tried: tried({ would_touch: 3 }), choice: { mode: "own_except", maxItems: 3 } }).act).toBe("run");
  });
  it("with no saved choice, or any mode that is not exactly «own» or «own_except», it is a card: nothing runs", () => {
    for (const choice of [null, { mode: "suggest" }, { mode: "off" }, { mode: "" }, { mode: undefined }, { mode: "OWN" }] as unknown[]) expect(ask({ choice }).act).toBe("ask");
  });
  it("a bad limit number never runs: NaN, a word, a negative, zero, a float, a huge number and a missing one all give a card", () => {
    for (const maxItems of [NaN, "abc", "1", -4, 0, 2.5, Infinity, undefined, null, 1e9, 51]) {
      const c: SolutionChoice = { mode: "own_except", maxItems };
      expect(ask({ tried: tried({ would_touch: 2 }), choice: c }).act).toBe("ask");
    }
    expect(ask({ tried: tried({ would_touch: 3 }), choice: { mode: "own_except", maxItems: 3 } }).act).toBe("run");
  });
  it("hostile shapes never run: inherited fields, hidden keys, getters that change, and objects that throw", () => {
    expect(ask({ tried: Object.create(tried()) }).act).toBe("refuse");
    const hidden = tried();
    Object.defineProperty(hidden, "extra", { value: 1, enumerable: false });
    expect(ask({ tried: hidden }).act).toBe("refuse");
    expect(ask({ tried: { ...tried(), [Symbol("x")]: 1 } }).act).toBe("refuse");
    expect(ask({ choice: Object.create({ mode: "own" }) }).act).toBe("ask");
    let reads = 0;
    const flip = { mode: "own_except", get maxItems() { return ++reads <= 3 ? 5 : NaN; } };
    ask({ tried: tried({ would_touch: 4 }), choice: flip });
    expect(reads).toBeLessThanOrEqual(1);
    const boom = { kind: "move_orders", summaryRef: "s", get would_touch(): number { throw new Error("x"); } };
    expect(ask({ tried: boom }).act).toBe("refuse");
    expect(parseRunAnswer(Object.create({ operation: "op_9", touched: 1 }), 5).ok).toBe(false);
  });
  it("a run answer is judged against a ceiling that must itself be a real count", () => {
    expect(parseRunAnswer({ operation: "op_9", touched: 500 }, tried({ would_touch: NaN })).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_9", touched: 2 }, 2).ok).toBe(true);
    expect(parseRunAnswer({ operation: "op_9", touched: 3 }, 2).ok).toBe(false);
  });
  it("a key carrying a phone number with separators is refused (9 digits or more in all)", () => {
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "A079-123-4567", would_touch: 1 }).ok).toBe(false);
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "sum_12", would_touch: 1 }).ok).toBe(true);
  });
  it("the doors are ready only when the value is exactly true", () => {
    for (const doorsReady of [false, "false", "true", 1, null, undefined]) expect(ask({ doorsReady }).act).toBe("ask");
  });
  it("a hand-built or forged try never passes: it is read again here", () => {
    expect(ask({ tried: { kind: "move_orders" } }).act).toBe("refuse");
    expect(ask({ tried: { ...tried(), extra: 1 } }).act).toBe("refuse");
    expect(ask({ tried: { ...tried(), would_touch: NaN } }).act).toBe("refuse");
    expect(ask({ tried: null }).act).toBe("ask");
    expect(ask({ tried: tried({ kind: "release_deferred" }) }).act).toBe("refuse");
    expect(ask({ tried: tried({ would_touch: 0 }) }).act).toBe("refuse");
  });
  it("a stale, future or unknown-time try is not enough", () => {
    expect(ask({ triedAtMs: NOW - TRY_MAX_AGE_MS - 1 }).act).toBe("ask");
    expect(ask({ triedAtMs: NOW + 5000 }).act).toBe("ask");
    expect(ask({ triedAtMs: null }).act).toBe("ask");
    expect(ask({ triedAtMs: NOW - TRY_MAX_AGE_MS }).act).toBe("run");
  });
  it("even «لحاله» has a hard ceiling", () => {
    expect(ask({ tried: tried({ would_touch: HARD_MAX_ORDERS + 1 }) }).act).toBe("ask");
  });
  it("money, creating, editing or cancelling an order and customer data are never run: a card, whatever the choice or the doors", () => {
    for (const k of NEVER_FROM_HERE) expect(ask({ kind: k }).act).toBe("ask");
    expect(ask({ kind: "wire_money_somewhere" }).act).toBe("refuse");
    expect(ask({ kind: "Money " }).act).toBe("ask");
  });
  it("the other two kinds run the same way, and the hard ceiling is the one «مين بينفّذ» already has", () => {
    for (const kind of ["return_no_answer", "release_deferred"]) expect(ask({ kind, tried: tried({ kind: kind as never }) }).act).toBe("run");
    expect(HARD_MAX_ORDERS).toBe(MAX_ITEMS_LIMIT);
    expect(ask({ tried: tried({ would_touch: MAX_ITEMS_LIMIT + 1 }) }).act).toBe("ask");
  });
  it("the kinds the site runs and the never-list share nothing", () => {
    expect([...SOLUTION_KINDS]).toEqual(["move_orders", "return_no_answer", "release_deferred"]);
    for (const k of NEVER_FROM_HERE) expect((SOLUTION_KINDS as readonly string[]).includes(k)).toBe(false);
  });
});

describe("what the order system's doors answer", () => {
  it("the try answer is exactly a kind, a summary number and a count", () => {
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "sum_12", would_touch: 4 })).toEqual({ ok: true, value: { kind: "move_orders", summaryRef: "sum_12", would_touch: 4 } });
  });
  it("any other field — a customer's name in any spelling, a nested list, a disguised key — refuses the answer whole", () => {
    const base = { kind: "move_orders", summaryRef: "s1", would_touch: 1 };
    for (const extra of [{ note: "x" }, { customer_name: "x" }, { phone: "1" }, { msisdn: "1" }, { rows: [{ customer: { name: "x" } }] }, { "ph\u200bone": "1" }, { "الاسم": "x" }]) expect(parseTryAnswer({ ...base, ...extra }).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op1", touched: 1, address: "x" }, tried()).ok).toBe(false);
  });
  it("a number that looks like a phone is not a summary or operation number", () => {
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "0791234567", would_touch: 1 }).ok).toBe(false);
    expect(parseTryAnswer({ kind: "move_orders", summaryRef: "s0791234567", would_touch: 1 }).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_0791234567", touched: 1 }, tried()).ok).toBe(false);
  });
  it("a bad count, kind or number is refused", () => {
    for (const bad of [null, [], { kind: "x", summaryRef: "s", would_touch: 1 }, { kind: "move_orders", summaryRef: "s s", would_touch: 1 }, { kind: "move_orders", summaryRef: "s", would_touch: -1 }, { kind: "move_orders", summaryRef: "s", would_touch: 1.5 }, { kind: "move_orders", summaryRef: "s", would_touch: 1e300 }]) expect(parseTryAnswer(bad).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_9", touched: 2 }, tried())).toEqual({ ok: true, value: { operation: "op_9", touched: 2 } });
    expect(parseRunAnswer({ operation: "", touched: 2 }, tried()).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_9", touched: 1e300 }, tried()).ok).toBe(false);
  });
  it("a run that touched more than the try said is refused (it has to be undone and the owner told)", () => {
    expect(parseRunAnswer({ operation: "op_9", touched: 3 }, tried({ would_touch: 2 })).ok).toBe(false);
    expect(parseRunAnswer({ operation: "op_9", touched: 2 }, tried({ would_touch: 2 })).ok).toBe(true);
  });
});
