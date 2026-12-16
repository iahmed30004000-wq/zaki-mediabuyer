/** D355 · the result limits of the ads page: the owner's starting numbers, read safely, and every result a pure function of them. */
import { describe, expect, it } from "vitest";
import { DEFAULT_RESULT_RULES, isUnfair, parseResultRules, resultOf, videoResultOf } from "@/core/ad-results";
import { readFileSync } from "node:fs";

describe("the limits", () => {
  it("start at the owner's numbers and are read safely (a part that does not hold goes back to its starting number)", () => {
    expect(parseResultRules(null)).toEqual(DEFAULT_RESULT_RULES);
    expect(parseResultRules({ successBelow: 2.5, failAbove: 5, unfairShareBelowPct: 8, recentDays: 5 })).toEqual({ successBelow: 2.5, failAbove: 5, unfairShareBelowPct: 8, recentDays: 5 });
    expect(parseResultRules({ successBelow: "x", unfairShareBelowPct: 500, recentDays: 0 })).toEqual(DEFAULT_RESULT_RULES);
    // the success limit over the fail limit is not a rule: both go back
    expect(parseResultRules({ successBelow: 6, failAbove: 4 })).toMatchObject({ successBelow: 3, failAbove: 4 });
  });
  it("they are the owner's to change in the settings (a card in the rules page and a checked door), not fixed in a screen", () => {
    expect(readFileSync("src/app/api/settings/[key]/route.ts", "utf8")).toContain('"ads.results"');
    expect(readFileSync("src/app/(app)/rules/page.tsx", "utf8")).toContain("AdResultsEditor");
    expect(readFileSync("src/server/settings.ts", "utf8")).toContain('"ads.results"');
  });
});

describe("the result of a cost", () => {
  const r = DEFAULT_RESULT_RULES;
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
