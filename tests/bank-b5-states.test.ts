/** B5 · the moves of a video between جديد · بالإعلان · ناجح · مظلوم · فاشل, from real ad runs and the owner's numbers. */
import { describe, expect, it } from "vitest";
import { DEFAULT_BANK, type AdRun, type BankSettings } from "@/core/bank-table";
import { nextStates, numberOf, type StateItem } from "@/core/bank-states";

const S: BankSettings = { ...DEFAULT_BANK, wrongedHours: 72, wrongedLimit: 5, successLimit: 3, pixelFactor: 1.16 };
const run = (o: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "KAMAAEYE", number: 183, active: false, spendUsd: 30, purchases: 14, livedHours: 120, at: 1, ...o });
const item = (o: Partial<StateItem> = {}): StateItem => ({ id: "a", product: "KAMAAEYE", number: 183, country: "SY", status: "in_ad", wrongedTimes: 0, ...o });
const one = (items: StateItem[], runs: AdRun[], s = S, max = 1) => nextStates(items, runs, s, () => max);

describe("the number of a video", () => {
  it("V183 is 183; anything else is nothing", () => {
    expect([numberOf("V183"), numberOf("V0"), numberOf("183"), numberOf(null), numberOf("V1234567")]).toEqual([183, 0, null, null, null]);
  });
});

describe("جديد → بالإعلان", () => {
  it("an ad with its name in its country starts it; another country's ad does not; a video with no country is left alone", () => {
    expect(one([item({ status: "new" })], [run({ active: true })])[0]).toMatchObject({ from: "new", to: "in_ad" });
    expect(one([item({ status: "new" })], [run({ country: "JO" })])).toEqual([]);
    expect(one([item({ status: "new", country: null })], [run({ country: "JO" })])).toEqual([]);
    expect(one([item({ status: "new" })], [])).toEqual([]);
  });
  it("an old finished run also shows it was used", () => {
    expect(one([item({ status: "new" })], [run()])[0]).toMatchObject({ to: "in_ad" });
  });
});

describe("بالإعلان → the end", () => {
  it("an ad that only waits (campaign paused, in review) is not over; one that never delivered is not a result", () => {
    expect(one([item()], [run({ ended: false })])).toEqual([]);
    expect(one([item()], [run({ ended: true })])[0]).toMatchObject({ to: "success" });
    expect(one([item()], [run({ livedHours: null, spendUsd: 0, purchases: 0 })])).toEqual([]);
    expect(one([item({ status: "wronged" })], [run({ ended: false })])[0]).toMatchObject({ to: "in_ad" });
    // a newer ad that never delivered does not hide an older one that finished
    expect(one([item()], [run({ at: 1 }), run({ at: 2, livedHours: null, spendUsd: 0, purchases: 0, ended: true })])[0]).toMatchObject({ to: "success" });
  });
  it("an ad still delivering keeps it in the ad", () => {
    expect(one([item()], [run({ active: true })])).toEqual([]);
    expect(one([item()], [run(), run({ active: true, at: 2 })])).toEqual([]);
  });
  it("success: ended, cost per real order at or under the owner's limit", () => {
    expect(one([item()], [run({ spendUsd: 30, purchases: 14 })])[0]).toMatchObject({ to: "success", why: "الإعلان خلص ونجح" });
  });
  it("failure: ended past the wronged limits, cost too high or no real order", () => {
    expect(one([item()], [run({ spendUsd: 60, purchases: 2 })])[0]).toMatchObject({ to: "failed" });
    expect(one([item()], [run({ spendUsd: 60, purchases: 0 })])[0]).toMatchObject({ to: "failed" });
  });
  it("wronged: stopped before the hours or under the spend: back in the bank once, then failed for good", () => {
    const early = run({ livedHours: 24, spendUsd: 40 });
    expect(one([item()], [early])[0]).toMatchObject({ to: "wronged", wrongedTimes: 1 });
    expect(one([item({ wrongedTimes: 1 })], [early])[0]).toMatchObject({ to: "failed", wrongedTimes: 1, why: "انظلم مرة تانية: فاشل نهائياً" });
    expect(one([item({ wrongedTimes: 1 })], [early], S, 2)[0]).toMatchObject({ to: "wronged", wrongedTimes: 2 });
  });
  it("the LAST ended run decides, in time order, whatever the order of the list", () => {
    const old = run({ at: 1, livedHours: 24 });
    const latest = run({ at: 2, spendUsd: 30, purchases: 14 });
    for (const runs of [[old, latest], [latest, old]]) expect(one([item({ wrongedTimes: 1 })], runs)[0]).toMatchObject({ to: "success" });
  });
  it("numbers not typed or a run that cannot be told: nothing moves, never a guess", () => {
    expect(one([item()], [run()], { ...S, successLimit: null })).toEqual([]);
    expect(one([item()], [run()], DEFAULT_BANK)).toEqual([]);
    expect(one([item()], [run({ spendUsd: null })])).toEqual([]);
    expect(one([item()], [run({ purchases: null })])).toEqual([]);
    expect(one([item()], [run({ livedHours: null })])).toEqual([]);
  });
});

describe("مظلوم → بالإعلان, and the ends", () => {
  it("a wronged video moves only when an ad of it delivers now", () => {
    expect(one([item({ status: "wronged", wrongedTimes: 1 })], [run({ livedHours: 24 })])).toEqual([]);
    expect(one([item({ status: "wronged", wrongedTimes: 1 })], [run({ livedHours: 24 }), run({ active: true, at: 2 })])[0]).toMatchObject({ to: "in_ad", wrongedTimes: 1 });
  });
  it("success and failure never move", () => {
    for (const status of ["success", "failed"] as const) expect(one([item({ status })], [run({ active: true }), run({ livedHours: 24 })])).toEqual([]);
  });
  it("one answer whatever the order of the items", () => {
    const a = item({ id: "a" });
    const b = item({ id: "b", number: 184, status: "new" });
    const runs = [run(), run({ number: 184, active: true })];
    expect(one([a, b], runs).map((c) => c.id).sort()).toEqual(["a", "b"]);
    expect(one([b, a], runs).map((c) => c.id).sort()).toEqual(["a", "b"]);
  });
});
