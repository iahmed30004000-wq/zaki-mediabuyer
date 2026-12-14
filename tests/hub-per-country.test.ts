/**
 * Hub per country (D276) · the second door of `hub-read.v1`: a row for every (video, country) of the bank, each country only from its own sheet and its own ads. Every number here is invented: the owner's limits are empty settings
 * and nothing below is one of them.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_BANK, type AdRun, type BankSettings, type SheetVideo } from "@/core/bank-table";
import { EMPTY_VIDEOS, packVideos, parseResultQuery, resultPage, unpackVideos, verdictOf, videoVerdicts, type StoredVideos } from "@/core/hub-results";
import { assertSafe } from "@/core/command-snapshot";

const T = new Date("2026-12-14T09:00:00Z");
const typed = (over: Partial<BankSettings> = {}): BankSettings => ({ ...DEFAULT_BANK, sheets: { SY: "sy!tab", JO: "jo!tab" }, words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"], ignore: [] }, wrongedLimit: 2, successLimit: 8, pixelFactor: 2, wrongedTimes: 2, ...over });
const vid = (country: "SY" | "JO", number: number, status = "جديد", product = "AA"): SheetVideo => ({ country, product, number, status });
const run = (country: "SY" | "JO", number: number, over: Partial<AdRun> = {}): AdRun => ({ country, product: "AA", number, active: false, spendUsd: 1, purchases: 0, at: 1, ...over });

describe("the verdict of one video", () => {
  const s = typed();
  it("is «new» for a video that never had an ad, and null when the owner's words cannot place it", () => {
    expect(verdictOf("جديد", [], s)).toBe("new");
    expect(verdictOf("كلمة ما حدا كتبها", [], s)).toBeNull();
    expect(verdictOf("جديد", [], typed({ words: { fresh: [], running: [], done: [], ignore: [] } }))).toBeNull();
  });
  it("follows the ads and the sheet: running, wronged once, wronged twice, succeeded, failed", () => {
    expect(verdictOf("جديد", [run("SY", 1, { active: true })], s)).toBe("running");
    expect(verdictOf("شغّال", [], s)).toBe("running");
    expect(verdictOf("تم", [run("SY", 1, { spendUsd: 1 })], s)).toBe("wronged");
    expect(verdictOf("جديد", [run("SY", 1, { spendUsd: 1 }), run("SY", 1, { spendUsd: 1, at: 2 })], s)).toBe("wronged_twice");
    expect(verdictOf("تم", [run("SY", 1, { spendUsd: 20, purchases: 10 })], s)).toBe("succeeded"); // 20 / 5 real orders = 4 <= 8
    expect(verdictOf("تم", [run("SY", 1, { spendUsd: 20, purchases: 2 })], s)).toBe("failed"); // 20 / 1 = 20 > 8
  });
  it("is null (never a guess) while a number the rule needs is not typed", () => {
    expect(verdictOf("تم", [run("SY", 1, { spendUsd: 20, purchases: 10 })], typed({ pixelFactor: null }))).toBeNull();
    expect(verdictOf("جديد", [run("SY", 1, { spendUsd: 1 })], typed({ wrongedLimit: null }))).toBeNull();
  });
});

describe("each country stands on its own", () => {
  const s = typed();
  it("a video used in Syria is «new» in Jordan: the Jordan row comes from the Jordan sheet and the Jordan ads only", () => {
    const sheet = [vid("SY", 7, "تم"), vid("JO", 7, "جديد")];
    const runs = [run("SY", 7, { spendUsd: 20, purchases: 10 })];
    const rows = videoVerdicts(sheet, runs, s, null, T);
    expect(rows.find((r) => r.country === "SY" && r.number === 7)!.verdict).toBe("succeeded");
    expect(rows.find((r) => r.country === "JO" && r.number === 7)!.verdict).toBe("new");
  });
  it("a Jordan ad never changes a Syria row, and a country with no sheet has no rows (nothing is copied across)", () => {
    const rows = videoVerdicts([vid("SY", 7)], [run("JO", 7, { active: true })], s, null, T);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ country: "SY", verdict: "new" });
  });
  it("the same number on both sheets is two rows; a number twice on one sheet is one; an archived video is left out", () => {
    const rows = videoVerdicts([vid("SY", 1), vid("JO", 1), vid("SY", 1), vid("SY", 2)], [], typed({ archived: { AA: [[2, 2]] } }), null, T);
    expect(rows.map((r) => `${r.country}${r.number}`)).toEqual(["JO1", "SY1"]);
  });
  it("«since» means changed since: a verdict that did not change keeps its day", () => {
    const first = videoVerdicts([vid("SY", 1)], [], s, null, new Date("2026-12-10T09:00:00Z"));
    const stored: StoredVideos = { builtAt: "x", ruleVersion: 1, rows: first };
    const same = videoVerdicts([vid("SY", 1)], [], s, stored, T);
    expect(same[0]!.changedDay).toBe(first[0]!.changedDay);
    const moved = videoVerdicts([vid("SY", 1)], [run("SY", 1, { active: true })], s, stored, T);
    expect(moved[0]!.changedDay).toBeGreaterThan(first[0]!.changedDay);
  });
});

describe("the stored copy", () => {
  it("packs small and reads back the same; a damaged row is dropped, never guessed", () => {
    const rows = videoVerdicts([vid("SY", 1), vid("JO", 2, "تم")], [], typed(), null, T);
    const back = unpackVideos(JSON.parse(JSON.stringify(packVideos({ builtAt: T.toISOString(), ruleVersion: 3, rows }))));
    expect(back).toEqual({ builtAt: T.toISOString(), ruleVersion: 3, rows });
    const bad = unpackVideos({ products: ["AA", "bad name"], rows: [[0, 0, 1, 0, 5], [0, 1, 2, 0, 5], [2, 0, 3, 0, 5], [0, 0, "x", 0, 5], [0, 0, 4, 9, 5], "junk"] });
    expect(bad.rows).toHaveLength(1);
    expect(unpackVideos(null)).toEqual(EMPTY_VIDEOS);
  });
});

describe("the door's page", () => {
  const rows = [
    ...[1, 2, 3].map((n) => ({ country: "SY" as const, product: "AA", number: n, verdict: "new" as const, changedDay: 20000 })),
    { country: "JO" as const, product: "AA", number: 1, verdict: "succeeded" as const, changedDay: 20500 },
    { country: "JO" as const, product: "BB", number: 5, verdict: null, changedDay: 20500 },
  ].sort((a, b) => (a.country + a.product + String(a.number).padStart(7, "0") < b.country + b.product + String(b.number).padStart(7, "0") ? -1 : 1));
  const stored: StoredVideos = { builtAt: T.toISOString(), ruleVersion: 4, rows };
  const q = (s = "") => parseResultQuery(new URLSearchParams(s)) as Exclude<ReturnType<typeof parseResultQuery>, string>;

  it("gives the contract's fields only, per country, with «basis» from the version of the owner's setting and the order system's figure null", () => {
    const p = resultPage(q(), stored, T);
    expect(p).toMatchObject({ schema: "hub-read.v1", builtAt: T.toISOString(), skipped: 0, nextCursor: null });
    expect(Object.keys(p.items[0]!).sort()).toEqual(["basis", "confirmedOrders", "country", "decidedOn", "number", "productCode", "verdict"]);
    const jo = p.items.find((i) => i.country === "JO" && i.productCode === "AA")!;
    expect(jo).toMatchObject({ number: "AA_V001", verdict: "succeeded", basis: "owner_rule_v4", confirmedOrders: null });
    expect(jo.decidedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // a video that decides nothing yet has no decision day; one the rule cannot place says null, not a word
    expect(p.items.find((i) => i.country === "SY")!.decidedOn).toBeNull();
    expect(p.items.find((i) => i.productCode === "BB")!.verdict).toBeNull();
    expect(() => assertSafe(p)).not.toThrow();
  });
  it("filters by country, product and «since»; pages with a cursor that is good for the same filters only", () => {
    expect(resultPage(q("country=SY"), stored, T).items.every((i) => i.country === "SY")).toBe(true);
    expect(resultPage(q("product=BB"), stored, T).items).toHaveLength(1);
    expect(resultPage(q("since=2026-01-01"), stored, T).items).toHaveLength(2); // only the rows that changed after (changedDay 20300)
    const first = resultPage(q("limit=2"), stored, T);
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = resultPage(q(`limit=2&cursor=${first.nextCursor}`), stored, T);
    const third = resultPage(q(`limit=2&cursor=${second.nextCursor}`), stored, T);
    expect([...first.items, ...second.items, ...third.items].map((i) => `${i.country}${i.number}`)).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
    expect(typeof parseResultQuery(new URLSearchParams(`limit=2&country=SY&cursor=${first.nextCursor}`))).toBe("string");
  });
  it("walks every row when one product code is the start of another (the cursor follows the order of the rows)", () => {
    const row = (product: string, number: number) => ({ country: "SY" as const, product, number, verdict: "new" as const, changedDay: 20000 });
    const prefix: StoredVideos = unpackVideos(packVideos({ builtAt: T.toISOString(), ruleVersion: 1, rows: [row("AB", 1), row("AB", 2), row("AB_C", 1), row("ABC", 1), row("ABC", 2), row("AB-D", 3)] }));
    const seen: string[] = [];
    let cursor = "";
    for (let i = 0; i < 10; i++) {
      const p = resultPage(q(`limit=1${cursor}`), prefix, T);
      seen.push(...p.items.map((x) => x.number));
      if (!p.nextCursor) break;
      cursor = `&cursor=${p.nextCursor}`;
    }
    expect(seen.sort()).toEqual(["AB-D_V003", "ABC_V001", "ABC_V002", "AB_C_V001", "AB_V001", "AB_V002"].sort());
  });
  it("refuses a bad query with a sentence; a never-built copy is empty with builtAt null", () => {
    for (const bad of ["country=XX", "product=a b", "since=2026-02-31", "limit=0", "cursor=%%%", `cursor=${Buffer.from(JSON.stringify({ f: "x", a: ["XX", "AA", 1] })).toString("base64url")}`]) expect(typeof parseResultQuery(new URLSearchParams(bad))).toBe("string");
    expect(resultPage(q(), EMPTY_VIDEOS, T)).toMatchObject({ items: [], builtAt: null, nextCursor: null });
  });
});
