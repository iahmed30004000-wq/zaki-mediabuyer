/** D355 · the result limits of the ads page: the owner's starting numbers, read safely, and every result a pure function of them. */
import { describe, expect, it, vi } from "vitest";
import { isUnfair, noSaleResultOf, parseResultRules, resultOf, videoResultOf } from "@/core/ad-results";
import { readFileSync } from "node:fs";
import { startingResultRules } from "./support/starting-values";


describe("the limits", () => {
  it("no number is written in the code: nothing readable = every limit «not set» and nothing is judged; the starting numbers are the setting's own value", () => {
    const none = { successBelow: null, failAbove: null, unfairShareBelowPct: null, recentDays: null, failNoOrderSpend: null };
    expect(parseResultRules(null)).toEqual(none);
    expect(parseResultRules({ successBelow: "x", unfairShareBelowPct: 500, recentDays: 0 })).toEqual(none);
    expect(resultOf(1, none)).toBeNull();
    expect(isUnfair(1, 100, none)).toBeNull();
    expect(startingResultRules()).toEqual({ successBelow: 3, failAbove: 4, unfairShareBelowPct: 10, recentDays: 3, failNoOrderSpend: null });
  });
  it("is read safely: a part that does not hold is «not set»; the success limit over the fail limit is a contradiction and judges nothing", () => {
    expect(parseResultRules({ successBelow: 2.5, failAbove: 5, unfairShareBelowPct: 8, recentDays: 5, failNoOrderSpend: 6 })).toEqual({ successBelow: 2.5, failAbove: 5, unfairShareBelowPct: 8, recentDays: 5, failNoOrderSpend: 6 });
    expect(parseResultRules({ successBelow: 6, failAbove: 4 })).toMatchObject({ successBelow: null, failAbove: null });
  });
  it("the least spend before a video with no sale fails is the owner's own number, or the fail limit itself when he set none; before that nothing is judged", () => {
    const r = startingResultRules();
    expect(noSaleResultOf(4, 0, r)).toBe("fail");
    expect(noSaleResultOf(3.99, 0, r)).toBeNull();
    expect(noSaleResultOf(10, 2, r)).toBeNull();
    expect(noSaleResultOf(10, null, r)).toBeNull();
    expect(noSaleResultOf(5, 0, { ...r, failNoOrderSpend: 6 })).toBeNull();
    expect(noSaleResultOf(6, 0, { ...r, failNoOrderSpend: 6 })).toBe("fail");
    expect(noSaleResultOf(50, 0, { ...r, failAbove: null })).toBeNull();
  });
  it("they are the owner's to change in the settings (a card in the rules page and a checked door), not fixed in a screen", () => {
    expect(readFileSync("src/app/api/settings/[key]/route.ts", "utf8")).toContain('"ads.results"');
    expect(readFileSync("src/app/(app)/rules/page.tsx", "utf8")).toContain("AdResultsEditor");
    expect(readFileSync("src/server/settings.ts", "utf8")).toContain('"ads.results"');
  });
});

describe("the result of a cost", () => {
  const r = startingResultRules();
  it("under 3$ success · 3$ to 4$ even · over 4$ fail · unknown is no result", () => {
    expect(resultOf(2.99, r)).toBe("success");
    expect(resultOf(3, r)).toBe("even");
    expect(resultOf(4, r)).toBe("even");
    expect(resultOf(4.01, r)).toBe("fail");
    expect(resultOf(null, r)).toBeNull();
    expect(resultOf(Number.NaN, r)).toBeNull();
  });
  it("changing the limits changes the result (nothing is fixed in the code)", () => {
    expect(resultOf(3.5, { ...r, successBelow: 4, failAbove: 5 })).toBe("success");
  });
  it("«مظلوم» = under a share of its ad set's spend; no spend or no ad set spend is no answer", () => {
    expect(isUnfair(9, 100, r)).toBe(true);
    expect(isUnfair(10, 100, r)).toBe(false);
    expect(isUnfair(5, 0, r)).toBeNull();
    expect(isUnfair(null, 100, r)).toBeNull();
  });
  it("a video's two results and which way the cost went", () => {
    const v = videoResultOf({ cost: 4.5, spend: 50 }, { cost: 2.5 }, 400, r);
    expect(v.since).toEqual({ cost: 4.5, result: "fail" });
    expect(v.recent).toEqual({ cost: 2.5, result: "success" });
    expect(v.trend).toBe("down");
    expect(v.unfair).toBe(false);
    expect(videoResultOf({ cost: 3, spend: 10 }, { cost: null }, 400, r).trend).toBeNull();
    expect(videoResultOf({ cost: 3, spend: 10 }, { cost: 3.5 }, 400, r).unfair).toBe(true);
  });
});

describe("a video that never spent is not a fail", () => {
  it("«فاشل بلا طلبات» needs a real spend: zero spend and zero orders judges nothing, whatever the limits are", () => {
    const r = { successBelow: 3, failAbove: 0, unfairShareBelowPct: 10, recentDays: 3, failNoOrderSpend: 0 };
    expect(noSaleResultOf(0, 0, r)).toBeNull();
    expect(noSaleResultOf(0.01, 0, r)).toBe("fail");
  });
});
