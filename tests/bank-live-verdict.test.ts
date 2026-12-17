/** D371 · a running video is judged from ITS ads: the real orders the OMS attributed to them (not only the pixel), the cost against the owner's limits, and «مظلوم» by its share of the group's spend. Plus the stored lives that a video with no number needs to be read back. */
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => "/ads/videos", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
import { BankVideoCard } from "@/components/bank/bank-video-card";
import { BANK_VIEW_KEY, viewOf } from "@/core/bank-views";
import { lifetimeOf } from "@/core/bank-success";
import { costOf, idKey, livesOf, parseLives, verdictOf, liveVerdictOf, VERDICTS, VERDICT_AR, barCountsOf, cardsFor, NO_FILTERS, type BankCard } from "@/core/bank-page";
import { isUnfair, resultOf } from "@/core/ad-results";
import type { AdRun } from "@/core/bank-table";
import { startingResultRules } from "./support/starting-values";


const run = (o: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "CLIARDEN", number: 115, active: true, spendUsd: 40, purchases: 10, livedHours: 72, at: 1, ...o });
const card = (o: Partial<BankCard> = {}): BankCard => ({ id: "c", number: null, name: "n", product: "AAA", productName: "حرير", country: "SY", day: null, maker: "muse", status: "in_ad", statusWord: "شغّال", tone: "plain", previewUrl: null, openUrl: null, script: null, uses: 1, orders: null, spendUsd: null, costPerOrder: null, run: "running", uploaded: true, hook: null, hooksAsked: false, adset: null, page: null, firstRunDay: null, trend: [], tired: false, ...o });

describe("the real orders", () => {
  it("the OMS's count of the video's orders wins over the pixel; with none the pixel ÷ factor; with neither nothing (never zero)", () => {
    expect(lifetimeOf([run({ realOrders: 20 }), run({ realOrders: 5 })], 1.16).orders).toBe(25);
    expect(lifetimeOf([run({ realOrders: null, purchases: 116 })], 1.16).orders).toBe(100);
    expect(lifetimeOf([run({ realOrders: null, purchases: 116 })], null).orders).toBeNull();
    // one run the OMS cannot count makes the OMS figure unknown: then the pixel (never a smaller sum)
    expect(lifetimeOf([run({ realOrders: 20, purchases: 58 }), run({ realOrders: null, purchases: 58 })], 1.16).orders).toBe(100);
    expect(lifetimeOf([run({ realOrders: 0 })], null).orders).toBe(0);
  });
  it("a video with real orders has a cost per order with NO pixel factor typed", () => {
    const l = livesOf([run({ realOrders: 20 })], null);
    expect(costOf(l[Object.keys(l)[0]!])).toBe(2);
  });
});

describe("the stored lives of a video with no number are read back (they were dropped)", () => {
  it("accepts `id:<row id>` and keeps the share; a bad key or a share over 100 is dropped", () => {
    const p = parseLives({ builtAt: "2026-12-17T10:00:00.000Z", lives: { [idKey("cm1abc2def3")]: { uses: 1, orders: 4, spendUsd: 12, share: 35.5 }, "id:x": { uses: 1 }, "AAA|1|SY": { uses: 1, orders: 1, spendUsd: 1, share: 250 } } });
    expect(Object.keys(p.lives)).toEqual(["id:cm1abc2def3", "AAA|1|SY"]);
    expect(p.lives["id:cm1abc2def3"]).toEqual({ uses: 1, orders: 4, spendUsd: 12, share: 35.5 });
    expect(p.lives["AAA|1|SY"]).toEqual({ uses: 1, orders: 1, spendUsd: 1 });
  });
});

describe("the share of the group", () => {
  it("a video's share is its spend over its ad set's spend (every video of the set), in its latest ad set; a missing spend anywhere = unknown", () => {
    const runs = [run({ bankId: "a", adSetId: "S1", spendUsd: 5, at: 5 }), run({ bankId: "b", adSetId: "S1", spendUsd: 45, at: 4 }), run({ bankId: "c", adSetId: "S2", spendUsd: 10, at: 3 })];
    const l = livesOf(runs, null);
    expect(l[idKey("a")]!.share).toBe(10);
    expect(l[idKey("b")]!.share).toBe(90);
    expect(l[idKey("c")]!.share).toBe(100);
    expect(livesOf([run({ bankId: "a", adSetId: "S1", spendUsd: null }), run({ bankId: "b", adSetId: "S1", spendUsd: 3 })], null)[idKey("b")]!.share).toBeNull();
    // a COPY handed to a video by its name is not a second spend of the ad set
    expect(livesOf([run({ adSetId: "S1", spendUsd: 10, number: 1 }), run({ bankId: "z", nameCopy: true, adSetId: "S1", spendUsd: 10, number: 1 })], null)[idKey("z")]!.share).toBe(100);
  });
});

describe("an ad is one spend in its ad set", () => {
  it("an ad joined by its name AND by its creative, or by two bank rows of one file, is counted once in the set's total (so the share is not made smaller)", () => {
    const named = run({ adSetId: "S1", adId: "A1", spendUsd: 50, number: 1 });
    const viaCreative = run({ bankId: "x", adSetId: "S1", adId: "A1", spendUsd: 50 });
    const twin = run({ bankId: "y", adSetId: "S1", adId: "A1", spendUsd: 50 });
    const other = run({ bankId: "z", adSetId: "S1", adId: "A2", spendUsd: 50 });
    const l = livesOf([named, viaCreative, twin, other], null);
    // the set spent 100 (two ads), not 200
    expect(l[idKey("x")]!.share).toBe(50);
    expect(l[idKey("z")]!.share).toBe(50);
  });
});

describe("the live verdict", () => {
  const rules = startingResultRules();
  it("ناجح under the first limit · متعادل between · فاشل over the second · مظلوم under the share, which comes first", () => {
    expect(liveVerdictOf(resultOf(2.5, rules), false)).toBe("success");
    expect(liveVerdictOf(resultOf(3.5, rules), false)).toBe("even");
    expect(liveVerdictOf(resultOf(4.5, rules), false)).toBe("failed");
    expect(liveVerdictOf(resultOf(4.5, rules), isUnfair(5, 100, rules))).toBe("wronged");
    expect(liveVerdictOf(null, null)).toBeNull();
    expect(liveVerdictOf(null, false)).toBeNull();
  });
  it("the bank's own judgement of a finished run is final; the live one fills only a video not judged yet", () => {
    expect(verdictOf(card({ status: "failed", live: "success" }))).toBe("failed");
    expect(verdictOf(card({ status: "in_ad", live: "even" }))).toBe("even");
    expect(verdictOf(card({ status: "new", live: null }))).toBe("pending");
    expect(verdictOf(card({ status: "new" }))).toBe("pending");
  });
  it("the bar's verdict row is in the owner's order with «متعادل», and its counts and its filter follow the live verdict", () => {
    expect(VERDICTS).toEqual(["success", "even", "failed", "wronged", "pending"]);
    expect(VERDICT_AR.even).toBe("متعادل");
    const cards = [card({ id: "a", live: "success" }), card({ id: "b", live: "even" }), card({ id: "c", live: "failed" }), card({ id: "d", live: "wronged" }), card({ id: "e", live: null })];
    expect(barCountsOf(cards, NO_FILTERS).verdict).toEqual({ success: 1, even: 1, failed: 1, wronged: 1, pending: 1 });
    expect(cardsFor(cards, { ...NO_FILTERS, verdict: "even" }).map((c) => c.id)).toEqual(["b"]);
  });
});

describe("what is drawn", () => {
  const one = (c: BankCard) => render(h(BankVideoCard, { c, canAsk: false, onPlay: () => undefined, onDetails: () => undefined, onHistory: () => undefined }));
  it("a number nobody counted is not drawn (no «—», no empty block); a counted one is", () => {
    expect(one(card({ costPerOrder: null, orders: null }))).not.toContain("تكلفة المبيعة");
    expect(one(card({ costPerOrder: null, orders: null }))).not.toContain("—");
    expect(one(card({ costPerOrder: 2.5, orders: 40 }))).toContain("تكلفة المبيعة");
  });
  it("the saved choice of a view lives under a NEW key, so a person who has not chosen since the rows became the default sees the rows", () => {
    expect(BANK_VIEW_KEY).toBe("bank.view.v2");
    expect(viewOf(null)).toBe("list");
  });
});
