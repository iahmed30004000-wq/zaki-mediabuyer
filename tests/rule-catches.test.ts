import { describe, expect, it } from "vitest";
import { freshCatches } from "@/components/ui/motion/rules-motion";
import type { RuleCatch } from "@/core/motion";
import { BREACH_WORDS } from "@/core/run-rules";
import { CATCH_WINDOW_MS, MAX_CATCHES, catchClock, catchesOf, caughtToday, countByRule, deriveRuleCatches, type BreachRow, type RunLines } from "@/core/rule-catches";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const iso = (agoMs: number) => new Date(NOW - agoMs).toISOString();
const row = (id: string, agoMs: number, after: unknown, targetId: string | null = "daily-ideas", action = "run.rule_breach"): BreachRow => ({ id, action, targetId, after, createdAt: new Date(NOW - agoMs) });
const lines = (job: string, node: string, note: string, agoMs: number): RunLines => ({ job, nodeStates: { [node]: { status: "waiting", at: iso(agoMs), note } } });

describe("deriveRuleCatches", () => {
  it("turns a breach row into a catch with the plain line the run shows", () => {
    const note = `رسالة فيها رقم زبون — ${BREACH_WORDS.stop}`;
    const out = deriveRuleCatches([row("a1", 4_000, { node: "send", breach: "stop", rule: "no-private" })], [lines("daily-ideas", "send", note, 3_500)], NOW);
    expect(out).toEqual([{ id: "a1", rule: "no-private", message: note, at: iso(4_000) }]);
  });

  it("is newest first, only the last 30 minutes, at most 20", () => {
    const rows = [row("old", CATCH_WINDOW_MS + 1_000, { rule: "r" }), ...Array.from({ length: 25 }, (_, i) => row(`c${i}`, (i + 1) * 1_000, { rule: "r", breach: "skip" }))];
    const out = deriveRuleCatches(rows, [], NOW);
    expect(out).toHaveLength(MAX_CATCHES);
    expect(out[0]!.id).toBe("c0");
    expect(out.map((c) => c.id)).not.toContain("old");
    expect(out.map((c) => Date.parse(c.at))).toEqual([...out.map((c) => Date.parse(c.at))].sort((a, b) => b - a));
  });

  it("ids are stable: the same rows give the same ids", () => {
    const rows = [row("x1", 1_000, { rule: "r", breach: "hold" }), row("x2", 2_000, { rule: "r2", breach: "ask" })];
    expect(deriveRuleCatches(rows, [], NOW).map((c) => c.id)).toEqual(deriveRuleCatches([...rows].reverse(), [], NOW + 500).map((c) => c.id));
  });

  it("skips rows that are not a rule's catch: another action, no rule, a broken row, the future", () => {
    const rows = [row("a", 1_000, { rule: "r" }, "t", "rule.update"), row("b", 1_000, { node: "n" }), row("c", 1_000, null), row("d", 1_000, "text"), row("e", -10 * 60_000, { rule: "r" }), row("ok", 1_000, { rule: "r" })];
    expect(deriveRuleCatches(rows, [], NOW).map((c) => c.id)).toEqual(["ok"]);
  });

  it("without the line on the piece (it moved on) the same words are rebuilt from the audit row — never invented", () => {
    const out = deriveRuleCatches([row("a", 1_000, { node: "send", breach: "ask", rule: "r" })], [lines("daily-ideas", "send", "انقبلت — كمّلنا", 900)], NOW);
    expect(out[0]!.message).toBe(`القاعدة مسكت شي — ${BREACH_WORDS.ask}`);
    expect(deriveRuleCatches([row("b", 1_000, { rule: "r" })], [], NOW)[0]!.message).toBe("القاعدة مسكت شي");
  });

  it("a line of another task, another piece, another moment or another answer is not the catch's line", () => {
    const note = `السبب — ${BREACH_WORDS.hold}`;
    const r = row("a", 1_000, { node: "send", breach: "hold", rule: "r" });
    expect(deriveRuleCatches([r], [lines("other-task", "send", note, 900)], NOW)[0]!.message).toBe(`القاعدة مسكت شي — ${BREACH_WORDS.hold}`);
    expect(deriveRuleCatches([r], [lines("daily-ideas", "other", note, 900)], NOW)[0]!.message).toBe(`القاعدة مسكت شي — ${BREACH_WORDS.hold}`);
    expect(deriveRuleCatches([r], [lines("daily-ideas", "send", note, 20 * 60_000)], NOW)[0]!.message).toBe(`القاعدة مسكت شي — ${BREACH_WORDS.hold}`);
    expect(deriveRuleCatches([r], [lines("daily-ideas", "send", `السبب — ${BREACH_WORDS.ask}`, 900)], NOW)[0]!.message).toBe(`القاعدة مسكت شي — ${BREACH_WORDS.hold}`);
  });

  it("«ممنوع يتكرر»: the repeats of the piece, in its own words", () => {
    const note = "3 عنصر اتكرر خلال المدة — اتشالت وكمّلنا";
    expect(deriveRuleCatches([row("a", 1_000, { node: "ideas", breach: "skip", rule: "once-1", repeats: 3 })], [lines("daily-ideas", "ideas", note, 900)], NOW)[0]!.message).toBe(note);
    expect(deriveRuleCatches([row("b", 1_000, { node: "ideas", breach: "skip", rule: "once-1", repeats: 3 })], [], NOW)[0]!.message).toBe(note);
  });

  it("the closest line wins when a piece was caught twice", () => {
    const a = `الأولى — ${BREACH_WORDS.skip}`;
    const b = `التانية — ${BREACH_WORDS.skip}`;
    const out = deriveRuleCatches([row("x", 10_000, { node: "n", breach: "skip", rule: "r" }), row("y", 1_000, { node: "n", breach: "skip", rule: "r" })], [lines("daily-ideas", "n", b, 900), lines("daily-ideas", "n", a, 9_500)], NOW);
    expect(out.find((c) => c.id === "x")!.message).toBe(a);
    expect(out.find((c) => c.id === "y")!.message).toBe(b);
  });
});

describe("what a rule caught today", () => {
  const rows = [row("1", 60_000, { rule: "r1" }), row("2", 3 * 3_600_000, { rule: "r1" }), row("3", 5_000, { rule: "r2" }), row("4", 20 * 3_600_000, { rule: "r1" }), row("5", 1_000, { node: "x" })];
  it("counts by rule since midnight", () => {
    expect(countByRule(rows, NOW - 4 * 3_600_000, NOW)).toEqual({ r1: 2, r2: 1 });
  });
  it("a key and an id both name the rule; unknown is not zero", () => {
    expect(caughtToday({ r1: 2, "id-1": 1 }, { id: "id-1", key: "r1" })).toBe(3);
    expect(caughtToday({ same: 2 }, { id: "same", key: "same" })).toBe(2);
    expect(caughtToday({}, { id: "a", key: null })).toBe(0);
    expect(caughtToday(undefined, { id: "a", key: null })).toBeUndefined();
  });
  it("finds the catches of a rule by its key or id", () => {
    const all: RuleCatch[] = [{ id: "1", rule: "k", message: "m", at: iso(1) }, { id: "2", rule: "id", message: "m", at: iso(2) }, { id: "3", rule: "z", message: "m", at: iso(3) }];
    expect(catchesOf(all, { id: "id", key: "k" }).map((c) => c.id)).toEqual(["1", "2"]);
  });
  it("the ticker clock is Amman time", () => {
    expect(catchClock("2026-11-30T12:05:00.000Z")).toBe("15:05");
    expect(catchClock("nope")).toBe("");
  });
});

describe("freshCatches", () => {
  const c = (id: string, agoMs: number): RuleCatch => ({ id, rule: "r", message: "m", at: iso(agoMs) });
  it("only the catches of the last 12 seconds, oldest first", () => {
    expect(freshCatches([c("new", 2_000), c("old", 13_000), c("mid", 9_000)], NOW).map((x) => x.id)).toEqual(["mid", "new"]);
  });
  it("nothing when nothing caught anything", () => {
    expect(freshCatches([], NOW)).toEqual([]);
    expect(freshCatches([c("x", 60_000)], NOW)).toEqual([]);
    expect(freshCatches([{ ...c("bad", 0), at: "nope" }], NOW)).toEqual([]);
  });
  it("plays once per catch id, over polls", () => {
    const played = new Set<string>();
    const poll1 = freshCatches([c("a", 3_000)], NOW, played);
    expect(poll1.map((x) => x.id)).toEqual(["a"]);
    poll1.forEach((x) => played.add(x.id));
    // the next answer 5 s later still has «a» in its last 12 s: it does not play again; «b» does
    const poll2 = freshCatches([c("a", 8_000), c("b", 1_000)], NOW + 5_000, played);
    expect(poll2.map((x) => x.id)).toEqual(["b"]);
    poll2.forEach((x) => played.add(x.id));
    expect(freshCatches([c("a", 13_000), c("b", 6_000)], NOW + 10_000, played)).toEqual([]);
  });
  it("the page opened on an old catch does not replay it", () => {
    expect(freshCatches([c("yesterday", 25 * 60_000)], NOW)).toEqual([]);
  });
});
