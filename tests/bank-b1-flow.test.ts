/** B1 · the bank's flow: legal moves, who goes up next, the bar and the first wave, with every number injected (none lives in the code). */
import { describe, expect, it } from "vitest";
import { BANK_STATUSES, DEFAULT_FLOW, canMove, firstWave, flowAt, parseFlow, progressAll, progressOf, pullNext, settle, type BankItem, type BankStatus } from "@/core/bank-flow";

let n = 0;
const item = (status: BankStatus, over: Partial<BankItem> = {}): BankItem => ({ id: `v${++n}`, product: "KAMAA", country: "SY", status, wrongedTimes: 0, addedAt: `2026-12-${String(10 + (n % 15)).padStart(2, "0")}T00:00:00Z`, ...over });
const flow = { wrongedSlots: 2, maxWrongedTimes: 1, slots: { SY: { KAMAA: 10 } }, firstWaveShare: 0.5 };

describe("the moves of a video", () => {
  it("only the legal ones: new→in_ad, in_ad→end, wronged→in_ad; the ends never move", () => {
    const legal = [["new", "in_ad"], ["in_ad", "success"], ["in_ad", "wronged"], ["in_ad", "failed"], ["wronged", "in_ad"]];
    for (const a of BANK_STATUSES) for (const b of BANK_STATUSES) expect(canMove(a, b)).toBe(legal.some(([x, y]) => x === a && y === b));
  });
  it("a wronged outcome is a second chance once; wronged again is failed for good", () => {
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "wronged", flow)).toEqual({ status: "wronged", wrongedTimes: 1 });
    expect(settle({ status: "in_ad", wrongedTimes: 1 }, "wronged", flow)).toEqual({ status: "failed", wrongedTimes: 1 });
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "wronged", { maxWrongedTimes: 2 })).toEqual({ status: "wronged", wrongedTimes: 1 });
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "success", flow).status).toBe("success");
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "failed", flow).status).toBe("failed");
  });
  it("a video that is not in an ad cannot end: nothing changes", () => {
    for (const status of ["new", "wronged", "success", "failed"] as const) expect(settle({ status, wrongedTimes: 0 }, "success", flow)).toEqual({ status, wrongedTimes: 0 });
  });
});

describe("who goes up next", () => {
  it("new goes first, oldest first, up to what was asked", () => {
    const a = item("new", { addedAt: "2026-12-03T00:00:00Z" });
    const b = item("new", { addedAt: "2026-12-01T00:00:00Z" });
    const c = item("new", { addedAt: "2026-12-02T00:00:00Z" });
    expect(pullNext([a, b, c], flow, "KAMAA", "SY", 2).ids).toEqual([b.id, c.id]);
  });
  it("wronged is pulled only when no new is left, and stops the moment a new arrives", () => {
    const w1 = item("wronged", { addedAt: "2026-12-01T00:00:00Z" });
    const w2 = item("wronged", { addedAt: "2026-12-02T00:00:00Z" });
    expect(pullNext([w1, w2], flow, "KAMAA", "SY", 5)).toMatchObject({ ids: [w1.id, w2.id], fromWronged: 2, fromNew: 0 });
    const fresh = item("new");
    expect(pullNext([w1, w2, fresh], flow, "KAMAA", "SY", 5)).toMatchObject({ ids: [fresh.id], fromWronged: 0 });
  });
  it("wronged is limited to the room the owner gave, the oldest first; no room typed = never pulled", () => {
    const ws = [1, 2, 3].map((d) => item("wronged", { addedAt: `2026-12-0${d}T00:00:00Z` }));
    expect(pullNext(ws, { wrongedSlots: 2 }, "KAMAA", "SY", 9).ids).toEqual([ws[0]!.id, ws[1]!.id]);
    expect(pullNext(ws, { wrongedSlots: 0 }, "KAMAA", "SY", 9).ids).toEqual([]);
    expect(pullNext(ws, { wrongedSlots: null }, "KAMAA", "SY", 9).ids).toEqual([]);
  });
  it("only the product and country asked for; a bad count asks for nothing", () => {
    const other = item("new", { country: "JO" });
    const otherProduct = item("new", { product: "ZZ" });
    expect(pullNext([other, otherProduct], flow, "KAMAA", "SY", 3).ids).toEqual([]);
    for (const w of [0, -1, NaN, 2.5, Infinity]) expect(pullNext([item("new")], flow, "KAMAA", "SY", w).ids).toEqual([]);
  });
});

describe("the bar and the first wave", () => {
  const items = [item("new"), item("new"), item("in_ad"), item("wronged"), item("success"), item("failed"), item("new", { country: "JO" })];
  it("filled = new + in an ad + wronged; success and failed are out; the missing number is for the makers", () => {
    const p = progressOf(items, flow, "KAMAA", "SY");
    expect(p).toMatchObject({ slots: 10, filled: 4, missing: 6, ratio: 0.4 });
    expect(p.counts).toEqual({ new: 2, in_ad: 1, success: 1, wronged: 1, failed: 1 });
  });
  it("no slots typed = no target, no ratio (never zero as a guess)", () => {
    expect(progressOf(items, { slots: {} }, "KAMAA", "SY")).toMatchObject({ slots: null, missing: null, ratio: null });
    expect(progressOf(items, { slots: { SY: { KAMAA: 0 } } }, "KAMAA", "SY").ratio).toBeNull();
  });
  it("the first wave is the share of the slots minus what is already in an ad; nothing when not typed", () => {
    expect(firstWave(items, flow, "KAMAA", "SY")).toEqual({ target: 5, toLaunch: 2 });
    expect(firstWave(items, { ...flow, firstWaveShare: null }, "KAMAA", "SY")).toBeNull();
    expect(firstWave(items, { ...flow, slots: {} }, "KAMAA", "SY")).toBeNull();
  });
});

describe("the saved numbers", () => {
  it("garbage is left out, never guessed", () => {
    expect(parseFlow(null)).toEqual({ base: DEFAULT_FLOW, countries: {}, seasons: [] });
    const f = parseFlow({ slots: { SY: { kamaa: 100, BAD: -1, X: 1.5, "bad key": 3 }, XXX: { A: 1 } }, firstWaveShare: 2, wrongedSlots: "5", maxWrongedTimes: -1, seasons: [{ name: "", from: "01-01", to: "02-01" }, { name: "x", from: "13-01", to: "02-01" }] });
    expect(f.base).toEqual({ slots: { SY: { KAMAA: 100 } }, firstWaveShare: 0.5, wrongedSlots: null, maxWrongedTimes: 1, successMinSales: null });
    expect(f.seasons).toEqual([]);
    expect(parseFlow(Object.create({ slots: { SY: { A: 1 } } })).base).toEqual(DEFAULT_FLOW);
  });
  it("a season lays its numbers over the base on its days only, and wraps the new year", () => {
    const f = parseFlow({ slots: { SY: { KAMAA: 100, B: 50 } }, firstWaveShare: 0.5, wrongedSlots: 10, seasons: [{ name: "رمضان", from: "03-01", to: "03-30", slots: { SY: { KAMAA: 200 } }, firstWaveShare: 0.7 }, { name: "الشتا", from: "12-15", to: "01-15", wrongedSlots: null }] });
    expect(flowAt(f, "2027-03-10")).toMatchObject({ slots: { SY: { KAMAA: 200, B: 50 } }, firstWaveShare: 0.7, wrongedSlots: 10 });
    expect(flowAt(f, "2027-04-10")).toMatchObject({ slots: { SY: { KAMAA: 100, B: 50 } }, firstWaveShare: 0.5 });
    expect(flowAt(f, "2026-12-20").wrongedSlots).toBeNull();
    expect(flowAt(f, "2027-01-10").wrongedSlots).toBeNull();
    expect(flowAt(f, "2027-02-10").wrongedSlots).toBe(10);
    expect(flowAt(f, "not a day")).toEqual(f.base);
    expect(flowAt(f, "2027-13-45")).toEqual(f.base);
    expect(flowAt(f, "2027-02-31")).toEqual(f.base);
  });
});

describe("review fixes", () => {
  it("across the new year the season that started LATEST has the last word", () => {
    const f = parseFlow({ wrongedSlots: 1, seasons: [{ name: "الشتا", from: "12-15", to: "01-15", wrongedSlots: 5 }, { name: "بعد الراس", from: "01-05", to: "01-20", wrongedSlots: 9 }] });
    expect(flowAt(f, "2027-01-10").wrongedSlots).toBe(9);
    expect(flowAt(f, "2026-12-20").wrongedSlots).toBe(5);
    expect(flowAt(f, "2027-01-18").wrongedSlots).toBe(9);
  });
  it("case variants are one country and one product (the first wins); the lists are capped", () => {
    expect(parseFlow({ slots: { sy: { kamaa: 1 }, SY: { KAMAA: 2 } } }).base.slots).toEqual({ SY: { KAMAA: 1 } });
    const many = Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`P${i}`, 1]));
    expect(Object.keys(parseFlow({ slots: { SY: many } }).base.slots.SY!)).toHaveLength(500);
  });
  it("lookups take lower-case codes and never read a word like «constructor»", () => {
    const slots = { SY: { KAMAA: 10 } };
    expect(progressOf([], { slots }, "kamaa", "sy").slots).toBe(10);
    expect(progressOf([], { slots }, "constructor", "SY").slots).toBeNull();
    expect(progressOf([], { slots: { SY: {} } }, "length", "SY").slots).toBeNull();
  });
  it("progressAll equals progressOf for every pair, in one pass, and includes a pair with slots and no video", () => {
    const items = [item("new"), item("in_ad"), item("new", { country: "JO", product: "ZZ" })];
    const f = { slots: { SY: { KAMAA: 4, EMPTY: 3 } } };
    const all = progressAll(items, f);
    for (const p of all) expect(p).toEqual(progressOf(items, f, p.product, p.country));
    expect(all.map((p) => `${p.country}|${p.product}`).sort()).toEqual(["JO|ZZ", "SY|EMPTY", "SY|KAMAA"]);
  });
});

describe("second review", () => {
  it("the three numbers are per country and per season; the country's own beats the whole bank's, a season beats the base, a season's country beats its own", () => {
    const f = parseFlow({ firstWaveShare: 0.5, wrongedSlots: 4, maxWrongedTimes: 1, countries: { JO: { firstWaveShare: 0.3, maxWrongedTimes: 2 } }, seasons: [{ name: "عيد", from: "04-01", to: "04-10", firstWaveShare: 0.8, countries: { JO: { wrongedSlots: 9 } } }] });
    expect(flowAt(f, "2027-01-01", "SY")).toMatchObject({ firstWaveShare: 0.5, wrongedSlots: 4, maxWrongedTimes: 1 });
    expect(flowAt(f, "2027-01-01", "jo")).toMatchObject({ firstWaveShare: 0.3, wrongedSlots: 4, maxWrongedTimes: 2 });
    expect(flowAt(f, "2027-04-05", "SY")).toMatchObject({ firstWaveShare: 0.8, wrongedSlots: 4 });
    expect(flowAt(f, "2027-04-05", "JO")).toMatchObject({ firstWaveShare: 0.8, wrongedSlots: 9, maxWrongedTimes: 2 });
  });
  it("a season with a typo leaves the field out; it does not switch the base off", () => {
    const f = parseFlow({ firstWaveShare: 0.5, wrongedSlots: 3, seasons: [{ name: "x", from: "01-01", to: "12-31", firstWaveShare: 7, wrongedSlots: "5" }, { name: "y", from: "01-01", to: "12-31", wrongedSlots: null }] });
    expect(flowAt(f, "2027-06-01")).toMatchObject({ firstWaveShare: 0.5, wrongedSlots: null });
    expect(parseFlow({ seasons: [{ name: "x", from: "02-30", to: "03-01" }] }).seasons).toEqual([]);
  });
  it("29% of 100 slots is 29 (floating point), and the wave never asks for more than the bank has new", () => {
    const news = Array.from({ length: 50 }, () => item("new"));
    expect(firstWave(news, { slots: { SY: { KAMAA: 100 } }, firstWaveShare: 0.29 }, "KAMAA", "SY")).toEqual({ target: 29, toLaunch: 29 });
    expect(firstWave([item("new")], { slots: { SY: { KAMAA: 100 } }, firstWaveShare: 0.5 }, "KAMAA", "SY")).toEqual({ target: 50, toLaunch: 1 });
  });
  it("the wronged room is how many may be in use at once: the ones back in an ad use it up", () => {
    const back = item("in_ad", { wrongedTimes: 1 });
    const w = [1, 2, 3].map((d) => item("wronged", { addedAt: `2026-12-0${d}T00:00:00Z`, wrongedTimes: 1 }));
    expect(pullNext([back, ...w], { wrongedSlots: 2 }, "KAMAA", "SY", 9).ids).toEqual([w[0]!.id]);
    expect(pullNext([back, ...w], { wrongedSlots: 1 }, "KAMAA", "SY", 9).ids).toEqual([]);
  });
  it("a limit that is not a whole number never gives a second chance; an item with an odd status is not counted", () => {
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "wronged", { maxWrongedTimes: NaN })).toEqual({ status: "failed", wrongedTimes: 0 });
    expect(settle({ status: "in_ad", wrongedTimes: 0 }, "wronged", {} as never).status).toBe("failed");
    expect(progressOf([{ ...item("new"), status: "oops" as never }], { slots: {} }, "KAMAA", "SY").filled).toBe(0);
  });
});

describe("the owner's defaults", () => {
  it("nothing typed = his starting numbers (half goes up first, one more chance); an explicit empty stays empty; every default is editable", () => {
    expect(parseFlow({}).base).toMatchObject({ firstWaveShare: 0.5, maxWrongedTimes: 1, wrongedSlots: null });
    expect(parseFlow({ firstWaveShare: null }).base.firstWaveShare).toBeNull();
    expect(parseFlow({ firstWaveShare: 0.3, maxWrongedTimes: 2 }).base).toMatchObject({ firstWaveShare: 0.3, maxWrongedTimes: 2 });
    // a bad value falls back to his default, never to a number nobody chose
    expect(parseFlow({ firstWaveShare: 9 }).base.firstWaveShare).toBe(0.5);
  });
});

describe("third review (small)", () => {
  it("junk in front never pushes real entries out of the caps, and a country with no valid product does not hide a later valid one", () => {
    const junk = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`bad key ${i}`, 1]));
    expect(parseFlow({ slots: { sy: junk, SY: { A: 1 } } }).base.slots).toEqual({ SY: { A: 1 } });
  });
  it("a full wronged room says so, a lower-case flow gives one row per pair in a fixed order, and a NaN share gives no wave", () => {
    const w = item("wronged");
    expect(pullNext([w], { wrongedSlots: 0 }, "KAMAA", "SY", 1).note).toBe("المظلوم موجود بس المكان المخصّص إلو مليان");
    expect(pullNext([], { wrongedSlots: 3 }, "KAMAA", "SY", 1).note).toBe("ما في جديد ولا مظلوم");
    const rows = progressAll([item("new")], { slots: { sy: { kamaa: 2, a: 1 } } });
    expect(rows.map((r) => `${r.country}|${r.product}`)).toEqual(["SY|A", "SY|KAMAA"]);
    expect(firstWave([item("new")], { slots: { SY: { KAMAA: 10 } }, firstWaveShare: NaN }, "KAMAA", "SY")).toBeNull();
  });
});
