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
