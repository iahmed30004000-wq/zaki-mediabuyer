/**
 * «النتائج» (9-B, D278): the period control for results (every choice may end today; the numbers' reader is not touched), the filters in the address, the chips from the register, the source label drawn by code, and the page cursor.
 * Every name and number here is invented.
 */
import { describe, expect, it } from "vitest";
import { comparePeriod, MAX_PERIOD_DAYS, resultsPeriod, resultsPeriodQuery } from "@/core/compare";
import { chipsOf, decodeCursor, encodeCursor, keysOfChip, parseResultFilters, resultsAddress, sourceLabel, windowOf } from "@/core/results-filter";
import type { TypeView } from "@/core/result-types";

const NOW = new Date("2026-12-14T09:00:00Z"); // 14 Dec in Amman

describe("the period of «النتائج»", () => {
  it("defaults to the last seven days ENDING TODAY; today and yesterday are one day; a picked range may end today", () => {
    expect(resultsPeriod({}, NOW)).toEqual({ period: "7", from: "2026-12-08", to: "2026-12-14", days: 7 });
    expect(resultsPeriod({ p: "0" }, NOW)).toEqual({ period: "0", from: "2026-12-14", to: "2026-12-14", days: 1 });
    expect(resultsPeriod({ p: "y" }, NOW)).toMatchObject({ from: "2026-12-13", to: "2026-12-13" });
    expect(resultsPeriod({ p: "custom", from: "2026-12-10", to: "2026-12-14" }, NOW)).toEqual({ period: "custom", from: "2026-12-10", to: "2026-12-14", days: 5 });
  });
  it("puts a range in order, cuts it at today and caps it at the one longest range every screen shares", () => {
    expect(resultsPeriod({ p: "custom", from: "2026-12-14", to: "2026-12-10" }, NOW)).toMatchObject({ from: "2026-12-10", to: "2026-12-14" });
    expect(resultsPeriod({ p: "custom", from: "2026-12-10", to: "2027-01-30" }, NOW)).toMatchObject({ to: "2026-12-14" });
    const long = resultsPeriod({ p: "custom", from: "2026-01-01", to: "2026-12-14" }, NOW);
    expect(long.days).toBe(MAX_PERIOD_DAYS);
    expect(long.to).toBe("2026-12-14");
  });
  it("reads an old address with ?day= as that one day (never a day to come), and says nothing odd for what it cannot read", () => {
    expect(resultsPeriod({ day: "2026-12-05" }, NOW)).toEqual({ period: "custom", from: "2026-12-05", to: "2026-12-05", days: 1 });
    expect(resultsPeriod({ day: "2027-05-05" }, NOW)).toMatchObject({ from: "2026-12-14" });
    expect(resultsPeriod({ p: "zzz", from: "x", to: "y", day: "no" }, NOW).period).toBe("7");
  });
  it("gives the window's address back (empty for the default)", () => {
    expect(resultsPeriodQuery(resultsPeriod({}, NOW))).toBe("");
    expect(resultsPeriodQuery(resultsPeriod({ p: "y" }, NOW))).toBe("p=y");
    expect(resultsPeriodQuery(resultsPeriod({ p: "custom", from: "2026-12-10", to: "2026-12-12" }, NOW))).toBe("p=custom&from=2026-12-10&to=2026-12-12");
  });
  it("leaves what the numbers screens answer exactly as it was: a window that ends YESTERDAY, today never in it", () => {
    expect(comparePeriod({}, NOW)).toMatchObject({ from: "2026-12-07", to: "2026-12-13", days: 7, period: "7" });
    expect(comparePeriod({ p: "1" }, NOW)).toMatchObject({ from: "2026-12-13", to: "2026-12-13", days: 1 });
    expect(comparePeriod({ p: "30" }, NOW)).toMatchObject({ to: "2026-12-13", days: 30 });
    expect(comparePeriod({ p: "custom", from: "2026-12-10", to: "2026-12-20" }, NOW)).toMatchObject({ from: "2026-12-10", to: "2026-12-13" });
  });
  it("turns the window into instants of Amman days: from 00:00 of the first day to 00:00 of the day after the last", () => {
    const w = windowOf({ from: "2026-12-08", to: "2026-12-14" });
    expect(w.start.toISOString()).toBe("2026-12-07T21:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-14T21:00:00.000Z");
  });
});

describe("the filters in the address", () => {
  it("keeps what is readable and drops the rest (never an error page)", () => {
    expect(parseResultFilters({ type: "supplier", state: "waiting", source: "s-1", mine: "1", q: "  مورد   جديد " })).toEqual({ type: "supplier", state: "waiting", source: "s-1", line: null, mine: true, q: "مورد جديد", cursor: null });
    expect(parseResultFilters({ type: "a b", state: "weird", source: "../x", mine: "yes", q: "   " })).toEqual({ type: null, state: null, source: null, line: null, mine: false, q: null, cursor: null });
    expect(parseResultFilters({ q: "x".repeat(200) }).q).toHaveLength(60);
  });
  it("builds an address with a filter changed or taken away, keeping the rest, and a cursor only when it is the change", () => {
    const base = { type: "supplier", p: "y", cursor: "old" };
    expect(resultsAddress(base, { state: "waiting" })).toBe("/tasks/results?type=supplier&p=y&state=waiting");
    expect(resultsAddress(base, { type: undefined })).toBe("/tasks/results?p=y");
    expect(resultsAddress(base, { cursor: "next" })).toBe("/tasks/results?type=supplier&p=y&cursor=next");
    expect(resultsAddress({})).toBe("/tasks/results");
  });
});

const T = (over: Partial<TypeView> & { key: string }): TypeView => ({ nameAr: over.key, sortOrder: 0, hidden: false, mergedInto: null, needs: "", numbersOnly: false, status: "accepted", ...over });

describe("the chips", () => {
  const types = [T({ key: "b", nameAr: "ب", sortOrder: 2 }), T({ key: "a", nameAr: "أ", sortOrder: 1 }), T({ key: "old", mergedInto: "a" }), T({ key: "h", hidden: true }), T({ key: "m", needs: "money.view" }), T({ key: "n", status: "new" }), T({ key: "zero" })];
  it("are the types that have a result in the window, in the owner's order, each with its count; a merged type counts under the one it stands for; none is hidden, none empty", () => {
    const r = chipsOf(types, new Map([["a", 3], ["old", 2], ["b", 1], ["h", 9], ["zero", 0], ["", 4]]), "OWNER");
    expect(r.chips).toEqual([{ key: "a", name: "أ", count: 5 }, { key: "b", name: "ب", count: 1 }]);
    expect(r.all).toBe(3 + 2 + 1 + 9 + 4); // «الكل»: every card the role may read, a hidden type's included (hidden hides the chip, not the card)
  });
  it("leave out what the role may not read — the count too — and what the owner has not accepted yet", () => {
    const counts = new Map([["a", 3], ["m", 7], ["n", 5]]);
    const viewer = chipsOf(types, counts, "VIEWER");
    expect(viewer.chips.map((c) => c.key)).toEqual(["a"]);
    expect(viewer.all).toBe(3);
    const owner = chipsOf(types, counts, "OWNER");
    expect(owner.chips.map((c) => c.key).sort()).toEqual(["a", "m", "n"]);
    expect(owner.all).toBe(15);
  });
  it("a type merged into one the role may not read is not read through the old name", () => {
    const t = [T({ key: "costs", needs: "money.view" }), T({ key: "old", mergedInto: "costs" })];
    expect(chipsOf(t, new Map([["old", 4], ["costs", 2]]), "VIEWER")).toEqual({ all: 0, chips: [] });
    expect(chipsOf(t, new Map([["old", 4]]), "OWNER").chips).toEqual([{ key: "costs", name: "costs", count: 4 }]);
  });
  it("a chip stands for its type and every type merged into it", () => {
    expect(keysOfChip(types, "a").sort()).toEqual(["a", "old"]);
    expect(keysOfChip(types, "b")).toEqual(["b"]);
  });
});

describe("the source label", () => {
  const sources = [
    { key: "s1", nameAr: "بحث الموردين", status: "accepted", mergedInto: null },
    { key: "s2", nameAr: "مصدر جديد كتبو وكيل", status: "new", mergedInto: null },
    { key: "s3", nameAr: "قديم", status: "accepted", mergedInto: "s1" },
  ];
  it("is the task and the source by code; «—» when the card named none", () => {
    expect(sourceLabel("جولة الليل", ["s1"], sources, "MANAGER")).toBe("جولة الليل · بحث الموردين");
    expect(sourceLabel("جولة الليل", [], sources, "MANAGER")).toBe("جولة الليل · —");
    expect(sourceLabel("جولة الليل", ["ghost"], sources, "MANAGER")).toBe("جولة الليل · —");
  });
  it("reads «مصدر جديد» for everybody but the owner while the source is not accepted; the owner reads its name", () => {
    expect(sourceLabel("م", ["s2"], sources, "MANAGER")).toBe("م · مصدر جديد");
    expect(sourceLabel("م", ["s2"], sources, "OWNER")).toBe("م · مصدر جديد كتبو وكيل");
  });
  it("reads «مصدر جديد» for a hidden or not accepted source too, to a role that may not see it", () => {
    const hidden = [{ key: "h", nameAr: "مخفي", status: "accepted", mergedInto: null, hidden: true }, { key: "r", nameAr: "مرفوض", status: "rejected", mergedInto: null }];
    expect(sourceLabel("م", ["h"], hidden, "MANAGER")).toBe("م · مصدر جديد");
    expect(sourceLabel("م", ["r"], hidden, "MANAGER")).toBe("م · مصدر جديد");
    expect(sourceLabel("م", ["h"], hidden, "OWNER")).toBe("م · مخفي");
  });
  it("shows the first and «+N» for more, following a merge to the source that stands (the same source twice is one)", () => {
    expect(sourceLabel("م", ["s1", "s2"], sources, "OWNER")).toBe("م · بحث الموردين +1");
    expect(sourceLabel("م", ["s3", "s1"], sources, "OWNER")).toBe("م · بحث الموردين");
  });
});

describe("the page cursor", () => {
  const p = { from: "2026-12-08", to: "2026-12-14" };
  it("goes back only for the filters and the window it was made for", () => {
    const f = parseResultFilters({ type: "supplier" });
    const c = encodeCursor(f, p, { at: new Date("2026-12-13T10:00:00Z"), id: "c1" });
    expect(decodeCursor({ ...f, cursor: c }, p)).toEqual({ at: new Date("2026-12-13T10:00:00Z"), id: "c1" });
    expect(decodeCursor({ ...f, type: "other", cursor: c }, p)).toBeNull();
    expect(decodeCursor({ ...f, cursor: c }, { from: "2026-12-01", to: "2026-12-14" })).toBeNull();
    expect(decodeCursor({ ...f, cursor: "%%%" }, p)).toBeNull();
    expect(decodeCursor(f, p)).toBeNull();
  });
  it("a forged one (a date no database holds, a wrong shape) is the first page, never an error", () => {
    const f = parseResultFilters({ type: "supplier" });
    const forge = (o: object) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const good = decodeCursor({ ...f, cursor: encodeCursor(f, p, { at: new Date("2026-12-13T10:00:00Z"), id: "c1" }) }, p);
    expect(good).not.toBeNull();
    const key = JSON.parse(Buffer.from(encodeCursor(f, p, { at: new Date(0), id: "x" }), "base64url").toString()).f;
    for (const t of [1e20, -1e20, 1e300, 0]) expect(decodeCursor({ ...f, cursor: forge({ f: key, t, i: "c1" }) }, p), String(t)).toBeNull();
  });
});
