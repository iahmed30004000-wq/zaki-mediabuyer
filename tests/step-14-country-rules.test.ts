/**
 * Step 14 · rules per country and the number we judge by. Invented numbers only (G8).
 */
import { describe, expect, it } from "vitest";
import { exceptionNote, isException, parseCountryOverrides, rulesForMarket } from "@/core/country-rules";
import { DEFAULT_RULES, applyOverride, cleanOverride, overrideIsValid, readRules } from "@/core/rules-v2";
import { judgeAd, judgeAdSet, type AdFacts, type AdSetFacts } from "@/core/rulebook";

const rules = { ...DEFAULT_RULES, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 20 }, adsetPauseDays: 2 };
const day = (date: string, spend: number, orders: number, purchases: number) => ({ date, spend, orders, purchases });
const NOW = new Date("2026-12-15T21:30:00Z");

const adSet = (over: Partial<AdSetFacts> = {}): AdSetFacts => ({ adSetId: "S1", name: "S", accountMetaId: "act_1", productCode: "P1", ageHours: 500, breakeven: 10, startDay: "2026-12-01", days: [day("2026-12-14", 50, 1, 4), day("2026-12-13", 50, 1, 4)], attributionKnown: true, signalKnown: true, dailyBudget: 20, lastRaise: null, lastRevertAt: null, activeSetsInCampaign: 3, ...over }) as AdSetFacts;
const ad = (over: Partial<AdFacts> = {}): AdFacts => ({ adId: "A1", name: "A", accountMetaId: "act_1", adSetId: "S1", adSetAgeHours: 500, activeInAdSet: 3, activeSetsInCampaign: 3, adSetSpend: 100, startDay: "2026-12-01", days: [day("2026-12-14", 30, 0, 1), day("2026-12-13", 0, 0, 0)], attributionKnown: false, signalKnown: true, breakeven: 10, ...over });

describe("nothing changes until the owner chooses", () => {
  it("the default is «متل اليوم», no overrides = the base rules for every market", () => {
    expect(DEFAULT_RULES.numberBasis).toBe("mixed");
    expect(rulesForMarket(rules, {}, "SY")).toBe(rules);
    expect(rulesForMarket(rules, { JO: { numberBasis: "meta" } }, "SY")).toBe(rules);
    expect(readRules({ judgeDays: 4 }).numberBasis).toBe("mixed");
    expect(readRules({ numberBasis: "banana" }).numberBasis).toBe("mixed");
  });
  it("«mixed» judges the same as before: the order system where it names the ad, else the pixel × the factor", () => {
    expect(judgeAdSet(adSet(), rules, NOW).decision?.sentence).toContain("من طلبات الـ OMS");
    const noAttr = judgeAdSet(adSet({ attributionKnown: false }), rules, NOW).decision?.sentence ?? "";
    expect(noAttr).toContain(`من البكسل × ${rules.realCostFactor}`);
    expect(noAttr).not.toContain("استثناء");
  });
});

describe("what each choice judges by", () => {
  it("«oms»: an ad the order system does not name is not judged (held with the reason), never guessed", () => {
    const r = judgeAd(ad(), { ...rules, numberBasis: "oms" });
    expect(r.decision).toBeNull();
    expect(r.held?.why).toContain("الـOMS بس");
    expect(judgeAd(ad({ attributionKnown: true, days: [day("2026-12-14", 30, 0, 1)] }), { ...rules, numberBasis: "oms" }).decision?.rule).toBe("ad_spend_no_sale");
  });
  it("«meta»: Meta's number as it is; «meta_ratio»: × the country's ratio; both say «استثناء بكلمتك» in the decision", () => {
    const meta = judgeAdSet(adSet({ days: [day("2026-12-14", 50, 9, 4), day("2026-12-13", 50, 9, 4)] }), { ...rules, numberBasis: "meta", realCostFactor: 2 }, NOW);
    expect(meta.decision?.sentence).toContain("× 1)");
    expect(meta.decision?.sentence).toContain("استثناء بكلمتك");
    const ratio = judgeAdSet(adSet({ days: [day("2026-12-14", 50, 9, 4), day("2026-12-13", 50, 9, 4)] }), { ...rules, numberBasis: "meta_ratio", realCostFactor: 2 }, NOW);
    expect(ratio.decision?.sentence).toContain("× 2)");
    expect(ratio.decision?.sentence).toContain("استثناء بكلمتك");
  });
  it("only «meta» and «meta_ratio» are exceptions to the written rule", () => {
    expect([isException("mixed"), isException("oms"), isException("meta"), isException("meta_ratio")]).toEqual([false, false, true, true]);
    expect(exceptionNote({ numberBasis: "oms" })).toBe("");
  });
});

describe("a country's own rules", () => {
  it("its overrides lie over the base; another country is untouched", () => {
    const over = parseCountryOverrides({ JO: { numberBasis: "meta_ratio", realCostFactor: 1.3 } });
    const jo = rulesForMarket(rules, over, "JO");
    expect(jo).toMatchObject({ numberBasis: "meta_ratio", realCostFactor: 1.3, adsetPauseDays: 2 });
    expect(rulesForMarket(rules, over, "SY")).toBe(rules);
    expect(rulesForMarket(rules, over, null)).toBe(rules);
  });
  it("an unreadable override never changes a rule; the door refuses it", () => {
    expect(applyOverride(rules, { numberBasis: "banana" })).toBe(rules);
    expect(applyOverride(rules, { judgeDays: -5 })).toBe(rules);
    expect(overrideIsValid(rules, { numberBasis: "oms" })).toBe(true);
    expect(overrideIsValid(rules, { numberBasis: "banana" })).toBe(false);
    expect(overrideIsValid(rules, null)).toBe(false);
  });
  it("a country may change only what the night judge reads per market; the rest is refused or dropped", () => {
    for (const bad of [{ nightRound: "01:00" }, { maxPausesPerRound: 2 }, { returns: { stopShare: 0.1 } }, { breakeven: { P1: 5 } }, { ["__proto__"]: { x: 1 } }, { constructor: {} }]) {
      expect(overrideIsValid(rules, bad)).toBe(false);
      expect(applyOverride(rules, bad)).toBe(rules);
    }
    expect(overrideIsValid(rules, { ad: { ...rules.ad, spendZeroSales: 5 }, adsetPauseDays: 4, revert: rules.revert })).toBe(true);
    expect(parseCountryOverrides({ JO: { numberBasis: "meta", nightRound: "01:00", breakeven: {} } })).toEqual({ JO: { numberBasis: "meta" } });
  });
  it("what is saved is the validated shape: a wrong type is refused, a nested proto key is not kept", () => {
    expect(cleanOverride(rules, { judgeDays: "x" })).toBeNull();
    expect(cleanOverride(rules, { numberBasis: 3 })).toBeNull();
    expect(cleanOverride(rules, JSON.parse('{"ad":{"__proto__":{"x":1}}}'))).toBeNull();
    expect(cleanOverride(rules, { judgeDays: 4 })).toEqual({ judgeDays: 4 });
  });
  it("a held verdict is never tagged as an exception", () => {
    const r = judgeAd(ad({ adSetAgeHours: 1 }), { ...rules, numberBasis: "meta" });
    expect(r.decision).toBeNull();
    expect(r.held?.why).not.toContain("استثناء");
  });
  it("only a two-letter code with a plain object is kept", () => {
    expect(parseCountryOverrides({ JO: { judgeDays: 1 }, jo: { judgeDays: 1 }, SYR: {}, XX: [], YY: null, ZZ: "x" })).toEqual({ JO: { judgeDays: 1 } });
    expect(parseCountryOverrides(null)).toEqual({});
    expect(parseCountryOverrides([["JO", {}]])).toEqual({});
  });
});
