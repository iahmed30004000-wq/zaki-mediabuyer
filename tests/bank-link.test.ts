/** D369 · the pure side of the bank's data: one badge, the country the ads agree on, the maker of a folder, and the `V` number a name carries. */
import { describe, expect, it } from "vitest";
import { badgeOf, derivedCountry, indexByName, makerFor, numberInName, parseFolderMakers, runsOfBankRow } from "@/core/bank-link";
import { planFinals } from "@/core/bank-finals";
import { parseIntakeConfig } from "@/core/bank-intake";
import { livesOf } from "@/core/bank-page";
import { nextStates, type StateItem } from "@/core/bank-states";
import { DEFAULT_BANK, type AdRun } from "@/core/bank-table";

const card = (o: Record<string, unknown> = {}) => ({ status: null, run: null, uploaded: null, uses: null, ...o }) as never;

describe("ONE badge per video", () => {
  it("says what it is doing now, in an order: running, the verdict, stopped, on Meta but in no ad, not on Meta, nobody knows", () => {
    expect(badgeOf(card({ run: "running", status: "in_ad", uploaded: true })).word).toBe("شغّال");
    expect(badgeOf(card({ status: "success", run: "stopped", uploaded: true, uses: 2 }))).toMatchObject({ word: "ناجح", tone: "ok" });
    expect(badgeOf(card({ status: "wronged", uses: 1 }))).toMatchObject({ word: "مظلوم", tone: "warn" });
    expect(badgeOf(card({ status: "failed", uses: 1 }))).toMatchObject({ word: "فاشل", tone: "danger" });
    expect(badgeOf(card({ status: "new", uses: 3, run: "stopped" })).word).toBe("موقوف");
    expect(badgeOf(card({ status: "new", uploaded: true, uses: 0 })).word).toBe("مرفوع وما انحط بإعلان");
    expect(badgeOf(card({ status: "new", uploaded: false, run: "unused", uses: 0 })).word).toBe("مش مرفوع");
    expect(badgeOf(card()).word).toBe("بالبنك");
  });
  it("an old row keeps its own word (رابح · مرفوض…), never replaced by a guess; «بالبنك» and «مرفوع» of an old row are the ordinary ones", () => {
    expect(badgeOf(card({ statusWord: "رابح" }))).toMatchObject({ key: "legacy", word: "رابح" });
    expect(badgeOf(card({ statusWord: "مرفوض", uploaded: true })).word).toBe("مرفوض");
    expect(badgeOf(card({ statusWord: "بالبنك" })).word).toBe("بالبنك");
    expect(badgeOf(card({ statusWord: "رابح", status: "success", uses: 2 })).word).toBe("ناجح");
  });
  it("a guessed country is no country", () => {
    expect(derivedCountry([{ country: "SY", inferred: true }, { country: "SY" }])).toBeNull();
    expect(derivedCountry([{ country: "SY" }, { country: "SY" }])).toBe("SY");
  });
  it("never says two contradicting things: the three old words «مرفوع · متوقف · بالبنك» are one word now", () => {
    const words = new Set(["شغّال", "ناجح", "مظلوم", "فاشل", "موقوف", "مرفوع وما انحط بإعلان", "مش مرفوع", "بالبنك"]);
    for (const status of [null, "new", "in_ad", "success", "wronged", "failed"]) for (const run of [null, "running", "stopped", "unused"]) for (const uploaded of [null, true, false]) for (const uses of [null, 0, 2]) expect(words.has(badgeOf(card({ status, run, uploaded, uses })).word)).toBe(true);
  });
});

describe("the country, the maker, the number in a name", () => {
  it("the country is the one every ad agrees on, else none", () => {
    expect(derivedCountry([{ country: "SY" }, { country: "SY" }])).toBe("SY");
    expect(derivedCountry([{ country: "SY" }, { country: "JO" }])).toBeNull();
    expect(derivedCountry([])).toBeNull();
  });
  it("the maker: the letter of the name wins, then the folder the owner typed, else nobody", () => {
    const folders = parseFolderMakers({ ABCDEFGHIJ1: "muse", "bad id": "muse", ABCDEFGHIJ2: "robot" });
    expect(folders).toEqual({ ABCDEFGHIJ1: "muse" });
    expect(makerFor("shabab", "ABCDEFGHIJ1", folders)).toBe("shabab");
    expect(makerFor(null, "ABCDEFGHIJ1", folders)).toBe("muse");
    expect(makerFor(null, "OTHERFOLDER1", folders)).toBeNull();
  });
  it("planFinals gives a video without a letter the maker of the folder it was found under", () => {
    const plan = planFinals([{ id: "FILEID12345", name: "YUVA-261208-X13.mp4", root: "ABCDEFGHIJ1" }, { id: "FILEID12346", name: "YUVA-261208-M14.mp4", root: "ABCDEFGHIJ2" }], new Set(), null, { ABCDEFGHIJ1: "shabab", ABCDEFGHIJ2: "shabab" });
    expect(plan.add.map((a) => [a.vName, a.maker])).toEqual([["YUVA-261208-X13", "shabab"], ["YUVA-261208-M14", "muse"]]);
  });
  it("the intake config keeps the folder makers and the states interval the owner typed, and drops what does not read", () => {
    const c = parseIntakeConfig({ finalsMakers: { ABCDEFGHIJ1: "muse", x: "muse" }, statesEveryMin: 45 });
    expect(c.finalsMakers).toEqual({ ABCDEFGHIJ1: "muse" });
    expect(c.statesEveryMin).toBe(45);
    expect(parseIntakeConfig({ statesEveryMin: 1 }).statesEveryMin).toBe(30);
    expect(parseIntakeConfig(null).finalsMakers).toEqual({});
  });
  it("reads the V number a bank name carries; a final video's name carries none", () => {
    expect(numberInName("KAMAAEYE_V183_20261216_MUSE")).toBe(183);
    expect(numberInName("YUVA_V012")).toBe(12);
    expect(numberInName("YUVA-261208-M13")).toBeNull();
    expect(numberInName("HAVEN_V1234567")).toBeNull();
  });
});

describe("runs of a video with no number", () => {
  const run = (o: Partial<AdRun> = {}): AdRun => ({ country: "JO", product: "YUVA", number: 12, active: false, ended: true, spendUsd: 30, purchases: 14, livedHours: 120, at: 1, ...o });
  it("through its creative when it has any; else through the V number in its name, in any country", () => {
    const row = { id: "r1", productCode: "YUVA", vName: "YUVA_V12" };
    expect(runsOfBankRow(row, [run({ bankId: "r1" })], indexByName([run()])).map((r) => r.bankId)).toEqual(["r1"]);
    const byName = runsOfBankRow(row, [], indexByName([run(), run({ country: "SY" }), run({ number: 13 }), run({ product: "OTHER" })]));
    expect(byName.map((r) => [r.bankId, r.country])).toEqual([["r1", "JO"], ["r1", "SY"]]);
    expect(runsOfBankRow({ id: "r2", productCode: "YUVA", vName: "YUVA-261208-M13" }, [], indexByName([run()]))).toEqual([]);
  });
  it("such a video's life and its verdict follow its joined runs, never another video's", () => {
    const joined = [run({ bankId: "r1" }), run({ bankId: "other", spendUsd: 999 })];
    expect(livesOf(joined, null)["id:r1"]).toMatchObject({ uses: 1, spendUsd: 30 });
    const item: StateItem = { id: "r1", product: "YUVA", number: null, country: "JO", status: "in_ad", wrongedTimes: 0 };
    const changes = nextStates([item], joined, { ...DEFAULT_BANK, wrongedHours: 72, wrongedLimit: 5, successLimit: 3, pixelFactor: 1.16 }, () => 2);
    expect(changes.map((c) => [c.id, c.from])).toEqual([["r1", "in_ad"]]);
    // a number-joined video never sees a creative run
    const numbered: StateItem = { id: "n", product: "YUVA", number: 12, country: "JO", status: "new", wrongedTimes: 0 };
    expect(nextStates([numbered], [run({ bankId: "r1" })], DEFAULT_BANK, () => 2)).toEqual([]);
  });
});
