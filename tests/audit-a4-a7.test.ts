/**
 * AUDIT FIX A4–A7 (D119). Production: the dashboard counted 7 things waiting and its link opened a page that said nothing waits; a check read «written for
 * every product» with no products; a banner said «؟ ساعة»; and the «نسبة» rule opened an empty sheet and refused with the box's key.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ decisions: [] as unknown[], stuck: [] as unknown[], alerts: [] as { tone: string; key: string }[] }));
vi.mock("@/server/inbox", () => ({ loadInbox: async () => s.decisions }));
vi.mock("@/lib/tasks-view", () => ({ loadHomeTasks: async () => ({ stuck: { cards: s.stuck } }) }));
vi.mock("@/lib/today-view", () => ({ loadToday: async () => ({ alerts: s.alerts }) }));
vi.mock("@/server/directory", () => ({ taskKeysFor: async () => [] }));

import { loadNeeds } from "@/server/needs";
import { homePlan, needsOf } from "@/core/home";
import { numbersReadiness, type SourceFacts } from "@/core/numbers-readiness";
import { dataGate } from "@/core/rulebook";
import { RULE_SHAPES, MIX_VALUES } from "@/core/pieces";
import { ruleSegsRefusal } from "@/core/lego-push";
import { validateRule } from "@/core/sentence-rules";
import { ruleShapes } from "@/lego/adapter-rules";

beforeEach(() => Object.assign(s, { decisions: [], stuck: [], alerts: [] }));
const owner = { id: "u", role: "OWNER", demo: false } as never;

describe("A4 · the number on the dashboard is what the page holds", () => {
  it("stopped runs and alerts are in the same list the dashboard counts — nothing counted is missing from the page", async () => {
    s.stuck = [{ id: "r1" }, { id: "r2" }];
    s.alerts = [{ tone: "danger", key: "a" }, { tone: "warn", key: "b" }, { tone: "info", key: "c" }];
    const n = await loadNeeds(owner, homePlan("OWNER"));
    const total = needsOf({ decisions: n.decisions, stuck: n.stuck, alerts: n.warns, urgent: n.urgent }).total;
    expect(total).toBe(4);
    expect(n.decisions.length + n.stuck.length + n.urgent.length + n.warns.length).toBe(total);
    expect(n.told).toHaveLength(1);
  });

  it("with nothing waiting both say nothing", async () => {
    const n = await loadNeeds(owner, homePlan("OWNER"));
    expect(needsOf({ decisions: n.decisions, stuck: n.stuck, alerts: n.warns, urgent: n.urgent }).total).toBe(0);
  });
});

describe("A5 · no check over an empty set", () => {
  const facts: SourceFacts = { now: "2026-11-30T15:00:00Z", metaLinked: true, spendYesterday: true, omsLinked: true, omsLastPullAt: "2026-11-30T14:30:00Z", productsWithoutBreakeven: 0, unmappedFolders: 0, productsWithoutName: 0, stockFresh: true };
  const item = (f: SourceFacts, key: string) => numbersReadiness(f).find((i) => i.key === key)!;

  it("no products: not «written for every product» but «no products yet, they come from the OMS»", () => {
    for (const key of ["breakeven", "names"]) {
      const i = item({ ...facts, productsKnown: 0, productsChecked: 0 }, key);
      expect(i.ok, key).toBe(false);
      expect(i.text, key).toContain("ما في منتجات لسا — بتيجي من نظام الطلبات");
    }
  });
  it("products but none with numbers: still not a passed check", () => {
    expect(item({ ...facts, productsKnown: 47, productsChecked: 0 }, "breakeven").ok).toBe(false);
  });
  it("products that were checked and have it: passed", () => {
    expect(item({ ...facts, productsKnown: 47, productsChecked: 3 }, "breakeven").ok).toBe(true);
  });
});

describe("A6 · an unknown age is never «؟»", () => {
  it("never pulled: said as it is", () => {
    const g = dataGate(Infinity, 3);
    expect(g.ok).toBe(false);
    expect(g.why).toContain("ما في سحب ناجح لسا");
    expect(g.why).not.toContain("؟");
  });
  it("a known age still says its hours", () => {
    expect(dataGate(9.4, 3).why).toContain("9 ساعة");
  });
});

describe("A7 · the «نسبة» rule", () => {
  it("offers Arabic words and still takes his own", () => {
    const value = RULE_SHAPES.find((r) => r.key === "mix")!.slots.find((x) => x.key === "value")!;
    expect(value.options).toEqual([...MIX_VALUES]);
    expect(value.closed).toBeFalsy();
    expect(ruleSegsRefusal("mix", [{ slot: "what", value: "المصادر" }, { slot: "value", value: "من السعودية" }])).toBeNull();
    const chip = ruleShapes().mix!.mk().find((g) => typeof g !== "string" && (g as { slot?: string }).slot === "value") as { o?: string[]; c?: number };
    expect(chip.o).toEqual([...MIX_VALUES]);
    expect(chip.c).toBe(1);
  });

  it("no refusal of any shape ever shows a box's key", () => {
    for (const shape of RULE_SHAPES) {
      const keys = shape.slots.map((x) => x.key);
      const refusals = [
        ruleSegsRefusal(shape.key, []),
        ...keys.map((k) => ruleSegsRefusal(shape.key, [{ slot: k, value: " " }])),
        ...keys.map((k) => ruleSegsRefusal(shape.key, [{ slot: k, value: "x" }, { slot: k, value: "x" }])),
        ...keys.map((k) => ruleSegsRefusal(shape.key, [{ slot: k, value: "شي مش بالقائمة" }])),
        ruleSegsRefusal(shape.key, [{ slot: "colour", value: "red" }]),
        validateRule({ kind: shape.key, segs: [], then: null, scope: "all" }),
      ].filter((t): t is string => !!t);
      for (const t of refusals) for (const k of [...keys, "colour", shape.key]) expect(t, `${shape.key}: ${t}`).not.toMatch(new RegExp(`(^|[^a-z])${k}([^a-z]|$)`));
    }
  });
});
