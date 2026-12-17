/** D372 · the owner's rule «ولا رقم حكم بالكود أبداً»: a limit of a verdict written as a number in code is a count the ratchet refuses; the starting numbers live in ONE file, as the setting's own starting value; and every reader takes them from the settings. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { countSource, countRepo, STARTING_VALUES_FILE } from "../scripts/ui-rules";
import { STARTING_AD_RESULTS, STARTING_BANK_FLOW, STARTING_VIDEO_VERDICT } from "@/core/starting-values";
import { DEFAULT_SETTINGS } from "@/server/settings";

describe("the ratchet counts a limit written in code", () => {
  const n = (src: string, file = "src/core/some-judge.ts") => countSource(src, file).judgementLimits;
  it("a number given to a limit's name is a count; so is bringing back one of the old constants", () => {
    expect(n("export const X = { successBelow: 3, failAbove: 4 };")).toBe(2);
    expect(n("const edges = BAND_EDGES;")).toBe(1);
    expect(n("export const DEFAULT_RESULT_RULES = {};")).toBe(1);
    expect(n("const r = { unfairShareBelowPct: 10 };", "src/components/x.tsx")).toBe(1);
    expect(n("let failNoOrderSpend = 5;", "src/lib/x.ts")).toBe(1);
    expect(n("const r = { successMinSales: 200 };", "src/server/x.ts")).toBe(1);
  });
  it("reading a limit, a field held as text, a missing limit or a comment is not a count", () => {
    expect(n("const a = rules.successBelow; const b = { successBelow: Number(v) };")).toBe(0);
    expect(n('const [v] = useState({ successBelow: "3" });', "src/components/x.tsx")).toBe(0);
    expect(n("const r = { wrongedLimit: null, failAbove: null };")).toBe(0);
    expect(n("// successBelow: 3 is the starting value")).toBe(0);
  });
  it("the one place a starting number may be written is the starting-values file", () => {
    expect(STARTING_VALUES_FILE).toBe("src/core/starting-values.ts");
    expect(countSource("export const S = { successBelow: 3, failAbove: 4 };", STARTING_VALUES_FILE).judgementLimits).toBe(0);
    expect(n("export const S = { successBelow: 3 };", "src/core/other.ts")).toBe(1);
  });
  it("the repo has none, and the settings' defaults take their starting values from that file", () => {
    expect(countRepo(".").total.judgementLimits).toBe(0);
    expect(readFileSync("src/server/settings.ts", "utf8")).toContain("@/core/starting-values");
  });
});

describe("the starting values are the settings' own", () => {
  it("the three settings start at the starting-values file's objects, which no caller can change", () => {
    expect(DEFAULT_SETTINGS["ads.results"]).toBe(STARTING_AD_RESULTS);
    expect(DEFAULT_SETTINGS["bank.flow"]).toBe(STARTING_BANK_FLOW);
    expect(DEFAULT_SETTINGS["video.verdict"]).toBe(STARTING_VIDEO_VERDICT);
    expect(Object.isFrozen(STARTING_AD_RESULTS)).toBe(true);
    const rules = (STARTING_VIDEO_VERDICT as { rules: { when: { value: unknown }[] }[] }).rules;
    expect(Object.isFrozen(rules)).toBe(true);
    expect(Object.isFrozen(rules[0]!.when[0]!)).toBe(true);
  });
});

describe("one card for how a video is judged", () => {
  const page = readFileSync("src/app/(app)/rules/page.tsx", "utf8");
  it("the three cards are one («حكم الفيديو») with three parts, and the old titles are not cards of their own", () => {
    expect(page).toContain('<RuleCard id="video-judgement" title="حكم الفيديو"');
    for (const id of ["ad-results", "video-verdict", "video-limits"]) expect(page).toContain(`<section id="${id}"`);
    for (const t of ['title="تصنيف الفيديو"', 'title="نتيجة الفيديو والمجموعة"', 'title="حكم الفيديوهات"']) expect(page).not.toContain(t);
  });
  it("the bank and the ads page read the limits from the one setting (`ads.results`), and the door takes the new field", () => {
    expect(readFileSync("src/server/bank-page.ts", "utf8")).toContain('getSetting("ads.results")');
    expect(readFileSync("src/components/ads/groups/ad-groups-screen.tsx", "utf8")).toContain('getSetting("ads.results")');
    expect(readFileSync("src/app/api/settings/[key]/route.ts", "utf8")).toContain("failNoOrderSpend");
  });
});
