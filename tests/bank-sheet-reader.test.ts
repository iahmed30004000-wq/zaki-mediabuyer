/**
 * D290 · the bank table reads the owner's real two sheets: the product from the Meta name, a status column with two names, a closing bracket and any dash left out of a word, and a list of words that do not count.
 * The rows below are the shape of the owner's two tabs «بنك الفيديوهات» (invented job codes; no customer anywhere).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_BANK, bankOf, buildBankTable, sheetVideos, snapshotOf, tableForReader, videoState, wordKey, type AdRun, type BankSettings } from "@/core/bank-table";
import { verdictOf } from "@/core/hub-results";

const typed = (over: Partial<BankSettings> = {}): BankSettings => ({
  ...DEFAULT_BANK,
  sheets: { SY: "sy-sheet-id-xx!tab", JO: "jo-sheet-id-xx!tab" },
  columns: { number: "اسم ميتا", product: "المنتج", status: "الحالة، الحالة بالأردن" },
  words: { fresh: ["جديد — بالبنك", "جاهز بالبنك", "مظلوم — بيرجع مرة وحدة"], running: ["بالإعلانات — أول مرة", "شغّال بالأردن"], done: [], ignore: ["مرفوض — ما بيرجع", "محذوف — علبة زهرية قديمة", "مؤرشف — شكل قديم"] },
  wrongedLimit: 2,
  successLimit: 8,
  pixelFactor: 2,
  wrongedTimes: 2,
  ...over,
});
const run = (over: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "KAMAAEYE", number: 183, active: false, spendUsd: 15, purchases: 6, ...over });

// the owner's two tabs, as the reader gives them (an empty cell is not a key)
const SY = [
  { المنتج: "KAMAA", "اسم ميتا": "KamaaEye_V183", JOB: "KAMAA-000001-M01", الحالة: "بالإعلانات — أول مرة" },
  { المنتج: "KAMAA", "اسم ميتا": "KamaaEye_V184", JOB: "KAMAA-000001-M02", الحالة: "مظلوم — بيرجع مرة وحدة" },
];
const JO = [
  { المنتج: "KAMAA", الملف: "KAMAA-000001-M01", JOB: "x", "اسم ميتا": "KamaaEye_V183", "الحالة بالأردن": "جاهز بالبنك" },
  { المنتج: "KAMAA", الملف: "KAMAA-000001-M07", JOB: "y", "اسم ميتا": "KamaaEye_V189", "الحالة بالأردن": "شغّال بالأردن (3/12)" },
];

describe("1 · the product is the one the Meta name says", () => {
  it("a row whose product column says KAMAA and whose name says KamaaEye_V183 is KAMAAEYE: the video and its ads meet", () => {
    const { videos } = sheetVideos("SY", SY, typed().columns);
    expect(videos.map((v) => `${v.product}:${v.number}`)).toEqual(["KAMAAEYE:183", "KAMAAEYE:184"]);
    // the ad of V183 carries the same family code, so the table joins them (before: «KAMAA» and «KAMAAEYE» never met and the ad was «unplaced»)
    const t = buildBankTable(videos, [run({ active: true })], typed());
    expect(t.unplacedAds).toBe(0);
    expect(t.rows[0]).toMatchObject({ product: "KAMAAEYE", running: 1 });
  });
  it("the product column is only the fallback, for a cell with no «_V» name", () => {
    const { videos } = sheetVideos("SY", [{ المنتج: "tr1", "اسم ميتا": "184", الحالة: "جديد" }], { ...typed().columns, number: "اسم ميتا" });
    expect(videos).toEqual([{ country: "SY", product: "TR1", number: 184, status: "جديد" }]);
  });
});

describe("2 · the status column may have two names", () => {
  it("the Syria tab says «الحالة», the Jordan tab «الحالة بالأردن»: one setting reads both", () => {
    const cols = typed().columns;
    expect(sheetVideos("SY", SY, cols).videos.map((v) => v.status)).toEqual(["بالإعلانات — أول مرة", "مظلوم — بيرجع مرة وحدة"]);
    expect(sheetVideos("JO", JO, cols).videos.map((v) => v.status)).toEqual(["جاهز بالبنك", "شغّال بالأردن (3/12)"]);
  });
  it("one name alone still works as it did, and the setting may be sixty characters long", () => {
    expect(sheetVideos("SY", SY, { ...typed().columns, status: "الحالة" }).videos[0]!.status).toBe("بالإعلانات — أول مرة");
    const long = "الحالة، الحالة بالأردن، حالة الفيديو، وضع الفيديو بالبنك";
    expect(long.length).toBeGreaterThan(24);
    expect(bankOf({ columns: { status: long } }).columns.status).toBe(long);
    expect(bankOf({ columns: { status: "x".repeat(90) } }).columns.status).toHaveLength(60);
    expect(readFileSync("src/app/api/bank/route.ts", "utf8")).toContain("status: z.string().trim().min(1).max(60)");
  });
});

describe("3 · a closing bracket and any dash are left out when words are compared", () => {
  it("«شغّال بالأردن (3/12)» is «شغّال بالأردن»", () => {
    expect(wordKey("شغّال بالأردن (3/12)")).toBe(wordKey("شغّال بالأردن"));
    const v = sheetVideos("JO", JO, typed().columns).videos[1]!;
    expect(videoState(v.status, [], typed())).toBe("running");
  });
  it("a long dash, a short dash and a hyphen are the same word", () => {
    expect(wordKey("بالإعلانات — أول مرة")).toBe(wordKey("بالإعلانات – أول مرة"));
    expect(wordKey("بالإعلانات — أول مرة")).toBe(wordKey("بالإعلانات-أول مرة"));
    expect(videoState("جديد - بالبنك", [], typed())).toBe("up");
  });
  it("a dash left behind by the bracket goes too", () => {
    expect(wordKey("جديد - (3/12)")).toBe(wordKey("جديد"));
  });
  it("only the CLOSING bracket goes: a word that is only a bracket, or a bracket in the middle, stays", () => {
    expect(wordKey("(3/12)")).toBe("(3/12)");
    expect(wordKey("أ (ب) ج")).toContain("(ب)");
  });
});

describe("4 · «ما بتنعدّ»: left out of every count and said apart", () => {
  const videos = [
    { country: "SY" as const, product: "KAMAAEYE", number: 190, status: "مرفوض — ما بيرجع" },
    { country: "SY" as const, product: "KAMAAEYE", number: 191, status: "محذوف — علبة زهرية قديمة" },
    { country: "SY" as const, product: "KAMAAEYE", number: 192, status: "جديد — بالبنك" },
  ];
  it("they are not rows, not «can go up», and not «could not place»; they are counted in a line of their own", () => {
    const t = buildBankTable(videos, [], typed());
    expect(t.rows).toEqual([{ country: "SY", product: "KAMAAEYE", up: 1, running: 0, won: 0, failed: 0, wrongedTwice: 0, unknown: 0 }]);
    expect(t.ignored).toBe(2);
  });
  it("a rejected video whose last run was wronged is NOT «can go up» (it would have been, judged by its numbers)", () => {
    const wronged = [run({ number: 190, spendUsd: 0.5, purchases: 0 })];
    expect(videoState("مرفوض — ما بيرجع", wronged, typed({ words: { ...typed().words, ignore: [], done: ["مرفوض — ما بيرجع"] } }))).toBe("up");
    // the same word in BOTH lists: «does not count» wins (before the list existed, the done list judged it by its numbers: «up»)
    expect(videoState("مرفوض — ما بيرجع", wronged, typed({ words: { ...typed().words, done: ["مرفوض — ما بيرجع"] } }))).toBe("unknown");
    expect(verdictOf("مرفوض — ما بيرجع", wronged, typed())).toBeNull(); // the hub's door keeps the row and says «cannot be told»
  });
  it("an ad that still delivers is running whatever the word says: the table does not hide it", () => {
    const t = buildBankTable([videos[0]!], [run({ number: 190, active: true })], typed());
    expect(t.ignored).toBe(0);
    expect(t.rows[0]).toMatchObject({ running: 1 });
  });
  it("the setting, the stored copy and the reader for Claude carry it; an old copy without it reads as zero", () => {
    expect(bankOf({}).words.ignore).toEqual([]);
    expect(bankOf({ words: { ignore: ["مرفوض", "مرفوض", ""] } }).words.ignore).toEqual(["مرفوض"]);
    const snap = snapshotOf({ builtAt: "2026-12-14T10:00:00.000Z", table: { rows: [], missing: [], ignored: 3 } });
    expect(snap.table!.ignored).toBe(3);
    expect(snapshotOf({ table: { rows: [] } }).table!.ignored).toBe(0);
    expect(tableForReader(snap).ignored_rows).toBe(3);
  });
  it("the settings card has the field and the route lets it through", () => {
    expect(readFileSync("src/components/settings/bank-panel.tsx", "utf8")).toContain("كلمات «ما بتنعدّ»");
    expect(readFileSync("src/app/api/bank/route.ts", "utf8")).toContain("ignore: Words.default([])");
  });
});

describe("the video registration's own sheet check keeps reading the product column first", () => {
  it("what the registration writes (the product column's code) is still found on the sheet, so a row is not added twice", () => {
    const cols = { number: "اسم ميتا", product: "المنتج", status: "الحالة" };
    const rows = [{ المنتج: "KAMAA", "اسم ميتا": "KamaaEye_V183", الحالة: "جديد" }];
    expect(sheetVideos("SY", rows, cols, { columnFirst: true }).videos[0]!.product).toBe("KAMAA");
    expect(sheetVideos("SY", rows, cols).videos[0]!.product).toBe("KAMAAEYE");
    const src = readFileSync("src/server/work-log.ts", "utf8");
    expect(src).toContain("{ columnFirst: true }");
  });
  it("a list of status names writes into the first name this sheet has (each country's sheet its own), and nothing when none is there", async () => {
    const { rowsForSheet } = await import("@/core/work-log");
    const cols = { number: "اسم ميتا", product: "المنتج", status: "الحالة، الحالة بالأردن" };
    const one = [{ number: "V190", productCode: "KAMAA" }];
    expect(rowsForSheet(["المنتج", "اسم ميتا", "الحالة"], cols, "جديد", one, new Set())).toEqual([["KAMAA", "V190", "جديد"]]);
    expect(rowsForSheet(["المنتج", "اسم ميتا", "الحالة بالأردن"], cols, "جديد", one, new Set())).toEqual([["KAMAA", "V190", "جديد"]]);
    expect(rowsForSheet(["المنتج", "اسم ميتا", "شي تاني"], cols, "جديد", one, new Set())).toBeNull();
  });
});

describe("the same answers after the per-build keys: a word list is read once per settings object", () => {
  it("a build of many videos counts every kind of dash the same, with the lists keyed once", () => {
    const s = typed();
    const many = Array.from({ length: 300 }, (_, i) => ({ country: "SY" as const, product: "KAMAAEYE", number: i + 1, status: i % 3 === 0 ? "جديد - بالبنك" : i % 3 === 1 ? "مرفوض – ما بيرجع" : "بالإعلانات — أول مرة" }));
    const t = buildBankTable(many, [], s);
    expect(t.rows[0]).toMatchObject({ up: 100, running: 100, unknown: 0 });
    expect(t.ignored).toBe(100);
  });
});

describe("a sheet that worked before keeps working", () => {
  it("a name whose family the site does not know falls back to the product column's code when that is known (the build's filter)", () => {
    const { videos } = sheetVideos("SY", [{ المنتج: "AA", "اسم ميتا": "Rana_V12", الحالة: "جديد - بالبنك" }], typed().columns);
    expect(videos[0]).toMatchObject({ product: "RANA", alt: "AA" });
    const known = new Set(["AA"]);
    const kept = videos.map((v) => (known.has(v.product) || !v.alt || !known.has(v.alt) ? v : { ...v, product: v.alt })).filter((v) => known.has(v.product));
    expect(kept).toHaveLength(1);
    expect(kept[0]!.product).toBe("AA");
    expect(readFileSync("src/server/bank-table.ts", "utf8")).toContain("!known.has(v.alt) ? v : { ...v, product: v.alt }");
  });
});
