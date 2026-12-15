import { describe, expect, it } from "vitest";
import { DEFAULT_BANK, adCountry, adVideo, bankOf, buildBankTable, doneOf, judgeRun, sheetVideos, videoNumber, videoState, wordKey, type AdRun, type BankSettings, type SheetVideo } from "@/core/bank-table";

// invented numbers only: nothing here is the owner's
const typed = (over: Partial<BankSettings> = {}): BankSettings => ({
  ...DEFAULT_BANK,
  sheets: { SY: "sheetid-sy-xx", JO: "sheetid-jo-xx" },
  words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"], ignore: [] },
  wrongedLimit: 1.5,
  successLimit: 7.5,
  pixelFactor: 3,
  wrongedTimes: 2,
  ...over,
});
const run = (over: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "AA", number: 1, active: false, spendUsd: 15, purchases: 6, ...over });
const vid = (over: Partial<SheetVideo> = {}): SheetVideo => ({ country: "SY", product: "AA", number: 1, status: "تم", ...over });

describe("names and numbers", () => {
  it("a video number comes out of a cell, an ad name or Arabic digits", () => {
    expect(videoNumber("SP_V012")).toBe(12);
    expect(videoNumber("V7")).toBe(7);
    expect(videoNumber("٠٠٩")).toBe(9);
    expect(videoNumber("بلا رقم")).toBeNull();
    expect(adVideo("AA_V003 · test")).toEqual({ product: "AA", number: 3 });
    expect(adVideo("حملة عادية")).toBeNull();
    expect(adVideo("XAA_V3x")).toEqual({ product: "XAA", number: 3 });
  });
  it("JO in the ad or the campaign name is Jordan, otherwise Syria", () => {
    expect(adCountry("AA_V1", "JO · AA")).toBe("JO");
    expect(adCountry("AA_V1 JO", null)).toBe("JO");
    expect(adCountry("AA_V1", "AA")).toBe("SY");
    expect(adCountry("JORDAN_V1", null)).toBe("SY"); // a word that only starts with JO is not the country mark
  });
  it("a sheet word is compared the way a person reads it", () => {
    expect(wordKey(" شغّال ")).toBe(wordKey("شغال"));
    expect(wordKey("أول")).toBe(wordKey("اول"));
  });
  it("the settings read back clean: a bad part falls back to «not typed»", () => {
    const s = bankOf({ wrongedLimit: -1, successLimit: "x", pixelFactor: 0, wrongedTimes: 99, sheets: { SY: "  id  ", JO: 5 }, archived: { AA: [[3, 1], [10, 20]], "bad code!": [[1, 2]] }, words: { fresh: ["جديد", "جديد", ""] } });
    expect(s.wrongedLimit).toBeNull();
    expect(s.successLimit).toBeNull();
    expect(s.pixelFactor).toBeNull();
    expect(s.wrongedTimes).toBeNull();
    expect(s.sheets).toEqual({ SY: "id", JO: null });
    expect(s.archived).toEqual({ AA: [[10, 20]] });
    expect(s.words.fresh).toEqual(["جديد"]);
    expect(bankOf(null)).toEqual(DEFAULT_BANK);
  });
});

describe("one run", () => {
  it("spent under the wronged limit = wronged; over it, the cost per REAL order against the success limit", () => {
    const s = typed();
    expect(judgeRun(run({ spendUsd: 1 }), s)).toBe("wronged");
    expect(judgeRun(run({ spendUsd: 15, purchases: 6 }), s)).toBe("won"); // 6 pixel purchases / 3 = 2 real orders, 7.5 each = at the limit
    expect(judgeRun(run({ spendUsd: 16, purchases: 6 }), s)).toBe("failed");
    expect(judgeRun(run({ spendUsd: 15, purchases: 0 }), s)).toBe("failed");
    expect(judgeRun(run({ spendUsd: 15, purchases: null }), s)).toBeNull(); // no purchases counted is not zero real orders
  });
  it("a limit that is not typed judges nothing: null, never a guess", () => {
    expect(judgeRun(run(), typed({ wrongedLimit: null }))).toBeNull();
    expect(judgeRun(run(), typed({ successLimit: null }))).toBeNull();
    expect(judgeRun(run(), typed({ pixelFactor: null }))).toBeNull();
    expect(judgeRun(run({ spendUsd: null }), typed())).toBeNull();
    // a wronged run needs only the wronged limit
    expect(judgeRun(run({ spendUsd: 1 }), typed({ successLimit: null, pixelFactor: null }))).toBe("wronged");
  });
});

describe("one video", () => {
  const s = typed();
  it("an ad delivering now = running, whatever the sheet says", () => {
    expect(videoState("جديد", [run({ active: true })], s)).toBe("running");
    expect(videoState("تم", [run({ active: true })], s)).toBe("running");
  });
  it("the sheet says running", () => expect(videoState("شغّال", [], s)).toBe("running"));
  it("new = can go up", () => expect(videoState("جديد", [], s)).toBe("up"));
  it("wronged once can go up again; wronged twice never returns", () => {
    expect(videoState("تم", [run({ spendUsd: 1 })], s)).toBe("up");
    expect(videoState("تم", [run({ spendUsd: 1 }), run({ spendUsd: 1 })], s)).toBe("wronged_twice");
    expect(videoState("جديد", [run({ spendUsd: 1 }), run({ spendUsd: 0.5 })], s)).toBe("wronged_twice");
  });
  it("the number of wronged runs that closes a video is the owner's", () => {
    expect(videoState("تم", [run({ spendUsd: 1 }), run({ spendUsd: 1 })], typed({ wrongedTimes: 3 }))).toBe("up");
  });
  it("not typed: a wronged video is not placed, and the table says which setting is empty", () => {
    expect(videoState("تم", [run({ spendUsd: 1 })], typed({ wrongedTimes: null }))).toBe("unknown");
    expect(videoState("جديد", [], typed({ wrongedTimes: null }))).toBe("up");
    const t = buildBankTable([vid()], [run({ spendUsd: 1 })], typed({ wrongedTimes: null }));
    expect(t.missing).toContain("wrongedTimes");
  });
  it("the last finished run is the LATEST by time, whatever the order the rows arrive in", () => {
    const won = run({ at: 200 });
    const wronged = run({ spendUsd: 1, at: 100 });
    expect(videoState("تم", [won, wronged], s)).toBe("won");
    expect(videoState("تم", [wronged, won], s)).toBe("won");
    expect(videoState("تم", [run({ at: 100 }), run({ spendUsd: 1, at: 200 })], s)).toBe("up");
  });
  it("a finished run that cannot be judged is not placed (not «up»)", () => {
    expect(videoState("جديد", [run({ purchases: null })], s)).toBe("unknown");
    expect(videoState("جديد", [run()], typed({ successLimit: null }))).toBe("unknown");
  });
  it("what the settings let the table tell comes from the settings, not from the rows", () => {
    const t = buildBankTable([vid({ status: "جديد" })], [], typed({ wrongedLimit: null, wrongedTimes: null, successLimit: null }));
    expect(t.known).toEqual({ running: true, up: true, won: false, failed: false, wrongedTwice: false });
    expect(buildBankTable([], [], typed({ words: { fresh: [], running: [], done: [], ignore: [] } })).known.up).toBe(false);
    expect(buildBankTable([], [], DEFAULT_BANK).known).toEqual({ running: false, up: false, won: false, failed: false, wrongedTwice: false });
  });
  it("done: how it ended comes from the last finished run", () => {
    expect(videoState("تم", [run()], s)).toBe("won");
    expect(videoState("تم", [run({ spendUsd: 30 })], s)).toBe("failed");
    expect(videoState("تم", [run({ spendUsd: 1 }), run()], s)).toBe("won");
  });
  it("done with no run, or an unknown word, is not placed", () => {
    expect(videoState("تم", [], s)).toBe("unknown");
    expect(videoState("شي غريب", [], s)).toBe("unknown");
    expect(videoState("", [], s)).toBe("unknown");
  });
  it("done while the owner has not typed the success limit is not placed", () => {
    expect(videoState("تم", [run()], typed({ successLimit: null }))).toBe("unknown");
  });
});

describe("the table", () => {
  it("counts per product per country, joined by product + number + country", () => {
    const sheet: SheetVideo[] = [
      vid({ number: 1, status: "جديد" }),
      vid({ number: 2, status: "شغّال" }),
      vid({ number: 3, status: "تم" }),
      vid({ number: 4, status: "تم" }),
      vid({ number: 5, status: "تم" }),
      vid({ country: "JO", number: 1, status: "جديد" }),
      vid({ product: "BB", number: 1, status: "جديد" }),
    ];
    const runs: AdRun[] = [run({ number: 3 }), run({ number: 4, spendUsd: 50 }), run({ number: 5, spendUsd: 1 }), run({ number: 5, spendUsd: 1 }), run({ country: "JO", number: 3 })];
    const t = buildBankTable(sheet, runs, typed());
    const sy = t.rows.find((r) => r.country === "SY" && r.product === "AA")!;
    expect(sy).toMatchObject({ up: 1, running: 1, won: 1, failed: 1, wrongedTwice: 1, unknown: 0 });
    expect(doneOf(sy)).toBe(3);
    expect(t.rows.find((r) => r.country === "JO")).toMatchObject({ product: "AA", up: 1 });
    expect(t.rows.find((r) => r.product === "BB")).toMatchObject({ up: 1 });
    expect(t.unplacedAds).toBe(1); // the Jordan run of video 3 sits on no Jordan sheet row
    expect(t.missing).toEqual([]);
  });
  it("archived ranges are left out and counted", () => {
    const t = buildBankTable([vid({ number: 5, status: "جديد" }), vid({ number: 50, status: "جديد" })], [], typed({ archived: { AA: [[1, 10]] } }));
    expect(t.rows[0]!.up).toBe(1);
    expect(t.archived).toBe(1);
  });
  it("a number twice on a sheet counts once", () => {
    const t = buildBankTable([vid({ status: "جديد" }), vid({ status: "جديد" })], [], typed());
    expect(t.rows[0]!.up).toBe(1);
  });
  it("with nothing typed every video is «not placed» and the table says what is empty", () => {
    const t = buildBankTable([vid({ status: "تم" })], [run()], { ...DEFAULT_BANK });
    expect(t.rows[0]).toMatchObject({ up: 0, won: 0, unknown: 1 });
    expect(t.missing).toEqual(expect.arrayContaining(["sheet", "words"]));
  });
  it("a done video waiting for a limit names the first empty one", () => {
    const t = buildBankTable([vid()], [run()], typed({ successLimit: null }));
    expect(t.rows[0]!.unknown).toBe(1);
    expect(t.missing).toContain("successLimit");
    expect(buildBankTable([vid()], [run()], typed({ wrongedLimit: null })).missing).toContain("wrongedLimit");
    expect(buildBankTable([vid()], [run()], typed({ pixelFactor: null })).missing).toContain("pixelFactor");
  });
  it("it never invents a zero for a product with no sheet row", () => {
    expect(buildBankTable([], [run()], typed()).rows).toEqual([]);
  });
});

describe("the sheet's rows", () => {
  const cols = DEFAULT_BANK.columns;
  it("a row becomes a video by the owner's header words; one with no number or product is skipped", () => {
    const { videos, skipped } = sheetVideos("SY", [{ الرقم: "AA_V012", المنتج: "aa", الحالة: "تم" }, { الرقم: "7", المنتج: "BB", الحالة: "جديد" }, { الرقم: "x", المنتج: "BB", الحالة: "جديد" }, { الرقم: "3", المنتج: "", الحالة: "جديد" }], cols);
    expect(videos).toEqual([{ country: "SY", product: "AA", number: 12, status: "تم" }, { country: "SY", product: "BB", number: 7, status: "جديد" }]);
    expect(skipped).toBe(2);
  });
  it("the product may come from the number cell itself", () => {
    expect(sheetVideos("JO", [{ الرقم: "CC_V5", الحالة: "جديد" }], cols).videos[0]).toMatchObject({ product: "CC", number: 5 });
  });
});

import { EMPTY_SNAPSHOT, afterTry, snapshotOf, snapshotOld, tableForReader } from "@/core/bank-table";

describe("the stored copy", () => {
  const table = buildBankTable([vid({ status: "جديد" })], [], typed());
  it("a good try replaces the table; a failed one keeps it and adds the sentence", () => {
    const good = afterTry(EMPTY_SNAPSHOT, { table }, "2026-12-14T06:00:00.000Z");
    expect(good).toMatchObject({ builtAt: "2026-12-14T06:00:00.000Z", error: null });
    const bad = afterTry(good, { error: "x".repeat(500) }, "2026-12-14T09:00:00.000Z");
    expect(bad.builtAt).toBe(good.builtAt);
    expect(bad.triedAt).toBe("2026-12-14T09:00:00.000Z");
    expect(bad.table).toEqual(good.table);
    expect(bad.error).toHaveLength(200);
  });
  it("what is read back is checked: junk becomes empty, a negative count becomes zero, a bad row is dropped", () => {
    expect(snapshotOf("junk")).toEqual(EMPTY_SNAPSHOT);
    const s = snapshotOf({ builtAt: "nope", table: { rows: [{ country: "SY", product: "AA", up: -3, running: "x" }, { country: "XX", product: "AA" }, { country: "JO", product: "bad code!" }], missing: ["sheet", "evil"] } });
    expect(s.builtAt).toBeNull();
    expect(s.table!.rows).toEqual([{ country: "SY", product: "AA", up: 0, running: 0, won: 0, failed: 0, wrongedTwice: 0, unknown: 0 }]);
    expect(s.table!.missing).toEqual(["sheet"]);
  });
  it("it is old when never built, when the last try failed, or when it is past the hours", () => {
    const good = afterTry(EMPTY_SNAPSHOT, { table }, "2026-12-14T06:00:00.000Z");
    expect(snapshotOld(EMPTY_SNAPSHOT, Date.parse("2026-12-14T07:00:00Z"), 6)).toBe(true);
    expect(snapshotOld(good, Date.parse("2026-12-14T07:00:00Z"), 6)).toBe(false);
    expect(snapshotOld(good, Date.parse("2026-12-14T14:00:00Z"), 6)).toBe(true);
    expect(snapshotOld(afterTry(good, { error: "e" }, "2026-12-14T08:00:00.000Z"), Date.parse("2026-12-14T08:30:00Z"), 6)).toBe(true);
  });
  it("what Claude reads is numbers only: product, country, counts: no sheet link, no id", () => {
    const out = tableForReader(afterTry(EMPTY_SNAPSHOT, { table }, "2026-12-14T06:00:00.000Z"));
    expect(out.rows).toEqual([{ country: "SY", product: "AA", can_go_up: 1, running: 0, won: 0, failed: 0, wronged_twice: 0, not_placed: 0 }]);
    expect(out).toMatchObject({ ads_not_in_the_bank: 0, bank_rows_left_out: 0, archived_rows: 0 });
    // a column the settings do not let the table tell is null for Claude too, never 0
    const noLimits = tableForReader(afterTry(EMPTY_SNAPSHOT, { table: buildBankTable([vid({ status: "جديد" })], [], typed({ wrongedLimit: null })) }, "2026-12-14T06:00:00.000Z"));
    expect(noLimits.rows[0]).toMatchObject({ can_go_up: 1, won: null, failed: null, wronged_twice: null });
    expect(JSON.stringify(out)).not.toMatch(/sheet|http|docs\.google/i);
  });
});
