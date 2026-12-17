/** D347 · the bank as the owner drew it: the filters, the ready filters, the sorts, where a video stands, the tired signal, the hook, the details and the seven views. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NO_FILTERS, PRESETS, cardsFor, countsOf, filtersOf, hookOf, moreCount, runOf, sortCards, tiredOf, type BankCard } from "@/core/bank-page";
import { BANK_VIEWS, viewOf } from "@/core/bank-views";
import { detailsOf } from "@/core/bank-details";

const card = (o: Partial<BankCard>): BankCard => ({
  id: "c", number: "V10", name: "AAA_V10", product: "AAA", productName: "حرير", country: "SY", day: "2026-12-10", maker: "muse", status: "new", statusWord: "جديد", tone: "plain",
  previewUrl: null, openUrl: null, script: null, uses: null, orders: null, spendUsd: null, costPerOrder: null,
  run: null, uploaded: false, hook: null, hooksAsked: false, adset: null, page: null, firstRunDay: null, trend: [], tired: false, ...o,
});
const cards = [
  card({ id: "a", number: "V10", day: "2026-12-01", costPerOrder: 2.5, orders: 40, spendUsd: 100, uses: 1, uploaded: true, run: "running", status: "in_ad", page: "SP", adset: "G1" }),
  card({ id: "b", number: "V11", day: "2026-12-05", costPerOrder: 3.5, orders: 220, spendUsd: 770, uses: 3, uploaded: true, run: "stopped", status: "success" }),
  card({ id: "c", number: "V12", day: "2026-12-09", costPerOrder: 5, orders: 10, spendUsd: 50, uses: 2, uploaded: true, run: "stopped", status: "wronged", tired: true, trend: [1, 2, 3, 4, 5, 6, 7] }),
  card({ id: "d", number: "V13", day: "2026-12-12", status: "new", run: "unused" }),
  card({ id: "e", number: "V14", day: null, status: "failed", hooksAsked: true, uploaded: true, run: "stopped" }),
];
const ids = (f: Partial<typeof NO_FILTERS>) => cardsFor(cards, { ...NO_FILTERS, ...f }).map((c) => c.id);

describe("the address says the filters, and junk is «all»", () => {
  it("reads every filter and ignores what is not a known shape", () => {
    const f = filtersOf({ q: " v1 ", run: "running", up: "yes", pg: "SP", grp: "G1", cost: "3to4", sfrom: "5", sto: "x", hk: "asked", from: "2026-12-01", to: "2026-12-31", sort: "sales", preset: "success" });
    // the old `run=running`, `preset=success` read as the bar's buttons (what is on is what the bar shows)
    expect(f).toMatchObject({ q: "v1", run: "all", badge: "running", verdict: "success", preset: "all", up: "yes", page: "SP", adset: "G1", cost: "mid", salesFrom: 5, salesTo: null, hooks: "asked", sort: "sales", range: { from: "2026-12-01", to: "2026-12-31" } });
    expect(filtersOf({ run: "x", up: "maybe", cost: "9", sort: "zzz", preset: "nope", pg: "<b>", from: "2026-13-40" })).toEqual(NO_FILTERS);
  });
  it("an address that repeats a name, or carries odd text, never breaks the page", () => {
    expect(filtersOf({ q: ["a", "b"] as unknown as string, sort: ["x"] as unknown as string })).toEqual(NO_FILTERS);
    // a page or ad-set name with symbols is kept (only compared for equality); control characters and markup are not
    expect(filtersOf({ grp: "عرض + شحن [جديد] #1" }).adset).toBe("عرض + شحن [جديد] #1");
    expect(filtersOf({ grp: "<b>x</b>" }).adset).toBe("all");
    expect(filtersOf({ grp: "x".repeat(130) }).adset).toBe("all");
  });
  it("counts the «more filters» that are on, and never the always-visible ones", () => {
    expect(moreCount(NO_FILTERS)).toBe(0);
    expect(moreCount({ ...NO_FILTERS, run: "running", cost: "low", salesFrom: 1, q: "v", country: "SY", sort: "sales", verdict: "success", badge: "running", section: "muse" })).toBe(2);
  });
});

describe("the filters cut the cards", () => {
  it("by search (the V number or the name), where it stands, uploaded or not, page, group, hooks", () => {
    expect(ids({ q: "v12" })).toEqual(["c"]);
    expect(ids({ run: "stopped" }).sort()).toEqual(["b", "c", "e"]);
    expect(ids({ up: "no" })).toEqual(["d"]);
    expect(ids({ page: "SP" })).toEqual(["a"]);
    expect(ids({ adset: "G1" })).toEqual(["a"]);
    expect(ids({ hooks: "asked" })).toEqual(["e"]);
  });
  it("a video no ad can be joined to is neither «uploaded» nor «not uploaded»: no claim, and the ready filter leaves it out", () => {
    const unknown = card({ id: "u", number: null, uploaded: null, run: null });
    const all = [...cards, unknown];
    const got = (f: Partial<typeof NO_FILTERS>) => cardsFor(all, { ...NO_FILTERS, ...f }).map((c) => c.id);
    expect(got({ preset: "unuploaded" })).toEqual(["d"]);
    expect(got({ up: "no" })).toEqual(["d"]);
    expect(got({ up: "yes" })).not.toContain("u");
  });
  it("by cost band (under the owner's success limit · between · over his fail limit — his numbers, here 3 and 4; no cost or no limit is in none), sales and uses ranges, and the calendar", () => {
    const edges = { low: 3, high: 4 };
    expect(ids({ cost: "low", edges })).toEqual(["a"]);
    expect(ids({ cost: "mid", edges })).toEqual(["b"]);
    expect(ids({ cost: "high", edges })).toEqual(["c"]);
    // with no limit set a band judges nothing
    expect(ids({ cost: "low" })).toEqual([]);
    // an address from before (the bands were named by their numbers) says the same band
    expect(filtersOf({ cost: "lt3" }).cost).toBe("low");
    expect(filtersOf({ cost: "gt4" }).cost).toBe("high");
    expect(ids({ salesFrom: 30, salesTo: 100 })).toEqual(["a"]);
    expect(ids({ usesFrom: 2 }).sort()).toEqual(["b", "c"]);
    expect(ids({ range: { from: "2026-12-05", to: "2026-12-09" } }).sort()).toEqual(["b", "c"]);
    // a video with no day is outside any range
    expect(ids({ range: { from: "2020-01-01", to: null } })).not.toContain("e");
  });
  it("the ready filters are names for a few filters, and their counts are what pressing them shows", () => {
    expect(ids({ preset: "success" })).toEqual(["b"]);
    expect(ids({ preset: "wronged" })).toEqual(["c"]);
    expect(ids({ preset: "unuploaded" })).toEqual(["d"]);
    expect(ids({ preset: "tired" })).toEqual(["c"]);
    // «بده هوكات»: wronged or tired, and nobody asked yet
    expect(ids({ preset: "needHooks" })).toEqual(["c"]);
    const n = countsOf(cards, NO_FILTERS).preset;
    for (const p of PRESETS) expect(n[p]).toBe(ids({ preset: p }).length);
  });
});

describe("the sorts put a missing number last, never first", () => {
  it("cheapest · sales · newest · spend", () => {
    expect(sortCards(cards, "cheapest").map((c) => c.id).slice(0, 3)).toEqual(["a", "b", "c"]);
    expect(sortCards(cards, "sales").map((c) => c.id).slice(0, 3)).toEqual(["b", "a", "c"]);
    expect(sortCards(cards, "spend").map((c) => c.id)[0]).toBe("b");
    expect(sortCards(cards, "newest").map((c) => c.id)[0]).toBe("d");
    expect(sortCards(cards, "cheapest").map((c) => c.id).slice(-2).sort()).toEqual(["d", "e"]);
  });
});

describe("where a video stands, the tired signal and the hook", () => {
  it("running · stopped · never used; an old row is not guessed", () => {
    expect(runOf("in_ad", 1, true)).toBe("running");
    expect(runOf("new", 0, false)).toBe("unused");
    expect(runOf("new", 2, true)).toBe("stopped");
    // nothing counted yet (a name with no V number): no light, no claim
    expect(runOf("new", null, null)).toBeNull();
    expect(runOf("success", 3, true)).toBe("stopped");
    expect(runOf(null, null, false)).toBeNull();
  });
  it("tired = the cost rose on each of the last three steps; a gap or a fall breaks it", () => {
    expect(tiredOf([null, null, null, 2, 3, 4, 5])).toBe(true);
    expect(tiredOf([1, 2, 3, 4, 3, 4, 5])).toBe(false);
    expect(tiredOf([1, 2, 3, null, 4, 5, 6])).toBe(false);
    expect(tiredOf([1, 2, 3])).toBe(false);
  });
  it("the hook is the first non-empty line, cut at 140", () => {
    expect(hookOf("\n\n  هوك أول  \nسطر تاني")).toBe("هوك أول");
    expect(hookOf("x".repeat(200))!.length).toBe(141);
    expect(hookOf("   ")).toBeNull();
    expect(hookOf(null)).toBeNull();
  });
});

describe("«تفاصيل الأرقام»", () => {
  it("rates from the sums; a rate with no base is «—», and a video with no ad has no numbers at all", () => {
    const d = detailsOf({ spendUsd: 100, impressions: 10_000, linkClicks: 200, video3s: 3_000, finished: 500, purchases: 30, adsetSpendUsd: 400 });
    expect(d).toMatchObject({ spendUsd: 100, ctr: 2, cpc: 0.5, hold3s: 30, completion: 5, metaPurchases: 30, shareOfAdset: 25 });
    const none = detailsOf({ spendUsd: null, impressions: 0, linkClicks: 0, video3s: 0, finished: 0, purchases: 0, adsetSpendUsd: null });
    expect(Object.values(none).every((v) => v === null)).toBe(true);
    expect(detailsOf({ spendUsd: 5, impressions: 0, linkClicks: 0, video3s: 0, finished: 0, purchases: 0, adsetSpendUsd: 0 }).cpc).toBeNull();
  });
});

describe("the seven views", () => {
  it("are seven, the remembered choice is read safely, and the default is the compact rows", () => {
    expect(BANK_VIEWS).toHaveLength(7);
    expect(BANK_VIEWS).toContain("wheel");
    expect(viewOf("table")).toBe("table");
    expect(viewOf("zzz")).toBe("list");
    expect(viewOf(null)).toBe("list");
  });
  it("the LED frame stands still under «reduce motion», has no light for a video never used, and is a picture only", () => {
    const led = readFileSync("src/components/bank/led.tsx", "utf8");
    expect(led).toContain("motion-reduce:animate-none");
    expect(led).toMatch(/unused: ""/);
    expect(led).toContain("aria-hidden");
    expect(readFileSync("tailwind.config.ts", "utf8")).toMatch(/led: "led 1\.6s/);
  });
  it("the player frames only a Drive address, sandboxed and with no referrer", () => {
    const p = readFileSync("src/components/bank/video-player.tsx", "utf8");
    expect(p).toContain("sandbox=");
    expect(p).toContain('referrerPolicy="no-referrer"');
  });
});
