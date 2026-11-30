import { describe, expect, it } from "vitest";
import { countKind, elapsedDays, goalSentence, isMoneyGoal, paceLine, periodBounds, planFor, readGoal, validateGoal } from "../src/core/goals";
import { validatePiece } from "../src/core/pieces";

// Amman is UTC+3 all year: 12:00 Amman = 09:00Z
const at = (day: string, hh = 12) => new Date(`${day}T${String(hh - 3).padStart(2, "0")}:00:00Z`);

describe("goal periods", () => {
  it("the week starts on Sunday", () => {
    expect(periodBounds("week", "2026-12-02")).toEqual({ from: "2026-11-29", to: "2026-12-05", days: 7 }); // a Wednesday
    expect(periodBounds("week", "2026-11-29").from).toBe("2026-11-29");
  });
  it("the month is the calendar month", () => {
    expect(periodBounds("month", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28", days: 28 });
    expect(periodBounds("month", "2026-12-31").days).toBe(31);
  });
  it("elapsed days count today's fraction", () => {
    const b = periodBounds("week", "2026-12-02");
    expect(elapsedDays(b, at("2026-12-02", 12))).toBeCloseTo(3.5, 5);
  });
});

describe("reading a goal", () => {
  const g = { counts: "ordersIn", target: 700, period: "week" as const };
  it("on pace halfway through", () => {
    const r = readGoal(g, 350, at("2026-12-02", 12));
    expect(r.state).toBe("pace");
    expect(r.expected).toBe(350);
    expect(r.neededPerDay).toBe(100);
  });
  it("behind and ahead", () => {
    expect(readGoal(g, 200, at("2026-12-02")).state).toBe("behind");
    expect(readGoal(g, 400, at("2026-12-02")).state).toBe("ahead");
    expect(readGoal(g, 700, at("2026-12-02")).state).toBe("reached");
  });
  it("not known is not zero", () => {
    const r = readGoal(g, null, at("2026-12-02"));
    expect(r.state).toBe("unknown");
    expect(r.reached).toBeNull();
    expect(r.expected).toBeNull();
    expect(paceLine(r, null, g.counts)).toBe("—");
  });
  it("the first minutes of a period are never behind", () => {
    expect(readGoal(g, 0, new Date("2026-11-28T21:05:00Z")).state).toBe("pace");
  });
  it("a rate is judged as it is, a cost wants to stay below", () => {
    expect(countKind("confirmRate")).toBe("level");
    expect(readGoal({ counts: "confirmRate", target: 70, period: "week" }, 75, at("2026-12-02")).state).toBe("reached");
    expect(readGoal({ counts: "confirmRate", target: 70, period: "week" }, 50, at("2026-12-02")).state).toBe("behind");
    expect(readGoal({ counts: "costPerOrder", target: 5, period: "week" }, 4, at("2026-12-02")).state).toBe("reached");
    expect(readGoal({ counts: "costPerOrder", target: 5, period: "week" }, 9, at("2026-12-02")).state).toBe("behind");
  });
  it("a counter is a flow", () => {
    expect(countKind("likes")).toBe("flow");
  });
  it("the pace line says what is needed and what we do", () => {
    const r = readGoal({ counts: "likes", target: 5000, period: "week" }, 1000, at("2026-12-02"));
    expect(paceLine(r, "لايك", "likes")).toMatch(/^لازم .* لايك باليوم، وإحنا على /);
  });
});

describe("money, sentence, plan", () => {
  it("profit goals are money", () => {
    expect(isMoneyGoal("expectedProfit")).toBe(true);
    expect(isMoneyGoal("ordersIn")).toBe(false);
    expect(isMoneyGoal("likes")).toBe(false);
  });
  it("the sentence", () => {
    expect(goalSentence({ period: "week", target: 5000, name: "لايك", ifBehind: "plan" })).toBe("هدف (أسبوعي): نوصل 5,000 لايك على كل شي، وإذا تأخرنا اقترح خطة");
  });
  it("validation", () => {
    expect(validateGoal({ name: "x", counts: "ordersIn", target: 5, period: "week", ifBehind: "notify" })).toBeNull();
    expect(validateGoal({ name: "x", counts: "ordersIn", target: 0, period: "week", ifBehind: "notify" })).not.toBeNull();
    expect(validateGoal({ name: "x", counts: "ordersIn", target: 5, period: "week", ifBehind: "task" })).not.toBeNull();
  });
  it("the plan is made of sound pieces", () => {
    const r = readGoal({ counts: "ordersIn", target: 700, period: "week" }, 100, at("2026-12-02"));
    const p = planFor({ name: "طلبات", counts: "ordersIn", period: "week" }, r);
    expect(p.steps.length).toBe(3);
    for (const s of p.steps) expect(validatePiece({ key: s.piece, slots: s.slots }).ok).toBe(true);
    expect(p.why).toContain("لازم");
  });
});
