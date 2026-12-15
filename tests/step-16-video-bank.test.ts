/**
 * Step 16 · the video bank's whole-run numbers, the proposed limits and the verdicts. Invented numbers only (G8).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CreativeRow } from "@/core/creative-performance";
import { NO_LIMITS, lifetimes, limitSentences, mayReplace, parseLimits, proposeLimits, verdictOf, wrongedRun, type Lifetime, type VideoLimits } from "@/core/video-bank";

const row = (over: Partial<CreativeRow>): CreativeRow => ({ ad_id: "A1", adset_id: "S1", campaign_id: "C1", ad_name: null, creative_code: "V1", country: "SY", product_code: "P1", date: "2026-12-01", spend_usd: 10, meta_spend_usd: 10, impressions: 100, video3s: 10, results: 0, pixel_cost: null, real_cost: null, orders: 0, mature_orders: 0, confirmed: 0, delivered: 0, collected: 0, rate_missing: null, ...over }) as CreativeRow;
const life = (over: Partial<Lifetime>): Lifetime => ({ code: "V", uses: 1, spend: 40, sales: 0, costPerSale: null, firstDay: "2026-12-01", lastDay: "2026-12-04", deadDays: 0, wronged: false, ...over });
const limits: VideoLimits = { successMinSales: 3, successMaxCost: 5, failDays: 3, failMinCost: 12, wrongedSharePct: 10 };

describe("a video's numbers over its whole run", () => {
  it("sums every ad and day of the video; the cost is the ratio of the sums", () => {
    const l = lifetimes([row({ date: "2026-12-01", spend_usd: 10, confirmed: 1 }), row({ date: "2026-12-02", spend_usd: 20, confirmed: 1 }), row({ ad_id: "A2", date: "2026-12-02", spend_usd: 10, confirmed: 0 }), row({ creative_code: null })]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ code: "V1", uses: 2, spend: 40, sales: 2, costPerSale: 20, firstDay: "2026-12-01", lastDay: "2026-12-02" });
  });
  it("no sale: the cost is «—» (null), never 0; unknown spend stays null", () => {
    expect(lifetimes([row({ spend_usd: 10 })])[0]!.costPerSale).toBeNull();
    expect(lifetimes([row({ spend_usd: null })])[0]!.spend).toBeNull();
  });
  it("dead days are days in a row that spent with no sale; a gap or a sale breaks the run", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05", "2026-12-06"].map((date) => row({ date }));
    expect(lifetimes(days)[0]!.deadDays).toBe(3);
    expect(lifetimes([...days, row({ date: "2026-12-02", confirmed: 1 })])[0]!.deadDays).toBe(2);
  });
});

describe("no verdict before the owner approves", () => {
  it("unapproved limits: every video is «بلا حكم» (null)", () => {
    expect(verdictOf(life({ sales: 9, costPerSale: 1 }), null)).toBeNull();
  });
  it("approved: success · failed · testing · new · wronged", () => {
    expect(verdictOf(life({ sales: 4, costPerSale: 4 }), limits)).toBe("success");
    expect(verdictOf(life({ sales: 4, costPerSale: 6 }), limits)).toBe("testing");
    expect(verdictOf(life({ deadDays: 3 }), limits)).toBe("failed");
    expect(verdictOf(life({ sales: 2, costPerSale: 20 }), limits)).toBe("failed");
    expect(verdictOf(life({ uses: 0, spend: null }), limits)).toBe("new");
    expect(verdictOf(life({ wronged: true }), limits)).toBe("wronged");
  });
  it("a video that earned its success is not failed for one dead patch; a day of undecided orders is not dead; an unknown rate leaves the cost unknown", () => {
    expect(verdictOf(life({ sales: 4, costPerSale: 4, deadDays: 5 }), limits)).toBe("success");
    const pending = [row({ date: "2026-12-01", orders: 2, mature_orders: 0 }), row({ date: "2026-12-02", orders: 0 })];
    expect(lifetimes(pending)[0]!.deadDays).toBe(1);
    const noRate = lifetimes([row({ confirmed: 1, rate_missing: "SYP" })])[0]!;
    expect([noRate.spend, noRate.costPerSale]).toEqual([null, null]);
  });
  it("a limit not typed never judges: with none typed a video that spent is only «عم يتجرّب»", () => {
    expect(verdictOf(life({ sales: 9, costPerSale: 1, deadDays: 9 }), NO_LIMITS)).toBe("testing");
  });
  it("a wronged run needs his share typed; a failed video is never a replacement", () => {
    expect(wrongedRun({ adSpend: 1, adSetSpend: 100, stopped: true }, NO_LIMITS)).toBe(false);
    expect(wrongedRun({ adSpend: 1, adSetSpend: 100, stopped: true }, limits)).toBe(true);
    expect(wrongedRun({ adSpend: 50, adSetSpend: 100, stopped: true }, limits)).toBe(false);
    expect(wrongedRun({ adSpend: 1, adSetSpend: 100, stopped: false }, limits)).toBe(false);
    expect(mayReplace("failed")).toBe(false);
    expect(mayReplace("success") && mayReplace("new") && mayReplace(null)).toBe(true);
  });
});

describe("the proposal comes from his own history and is never in force by itself", () => {
  const sold = (n: number, cost: number, sales: number): Lifetime => life({ code: `S${n}`, sales, spend: cost * sales, costPerSale: cost });
  it("fewer than three videos that sold: nothing is proposed for the limits that need them", () => {
    const p = proposeLimits([sold(1, 4, 5), sold(2, 6, 3)]);
    expect(p.limits.successMaxCost).toBeNull();
    expect(p.limits.successMinSales).toBeNull();
    expect(p.basedOn).toMatchObject({ videos: 2, withSales: 2 });
  });
  it("three or more: the median and the upper quartile of HIS numbers; «مظلوم» is never proposed", () => {
    const p = proposeLimits([sold(1, 4, 2), sold(2, 6, 4), sold(3, 8, 6), sold(4, 10, 8), life({ deadDays: 2 }), life({ code: "D2", deadDays: 4 }), life({ code: "D3", deadDays: 3 })]);
    expect(p.limits.successMaxCost).toBe(7);
    expect(p.limits.failMinCost).toBe(8.5);
    expect(p.limits.successMinSales).toBe(5);
    expect(p.limits.failDays).toBe(3);
    expect(p.limits.wrongedSharePct).toBeNull();
  });
});

describe("the limits as sentences and as the door takes them", () => {
  it("each definition reads as a sentence; an empty one says so", () => {
    expect(limitSentences(limits).join(" ")).toContain("3 مبيعة");
    expect(limitSentences(NO_LIMITS).every((s) => s.includes("ما انكتب"))).toBe(true);
  });
  it("only plain numbers in range are accepted", () => {
    expect(parseLimits(limits)).toEqual(limits);
    expect(parseLimits({ successMinSales: 1.5 })).toBeNull();
    expect(parseLimits({ failDays: -1 })).toBeNull();
    expect(parseLimits({ wrongedSharePct: 200 })).toBeNull();
    expect(parseLimits({ failDays: 0 })).toBeNull();
    expect(parseLimits({ failMinCost: 0 })).toBeNull();
    expect(parseLimits({ successMaxCost: 12, failMinCost: 12 })).toBeNull();
    expect(parseLimits({ successMaxCost: 5, failMinCost: 12 })).toMatchObject({ successMaxCost: 5, failMinCost: 12 });
    expect(parseLimits({ successMaxCost: "5" })).toBeNull();
    expect(parseLimits([])).toBeNull();
  });
  it("the limits are written only by the owner's door (the generic settings door refuses them)", () => {
    const door = readFileSync("src/app/api/settings/[key]/route.ts", "utf8");
    expect(door).not.toContain("video.limits");
    expect(door).not.toContain("video.lifetime");
    const route = readFileSync("src/app/api/videos/limits/route.ts", "utf8");
    expect(route).toContain('requireCapability("owner_only")');
  });
});
