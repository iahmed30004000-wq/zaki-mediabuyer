import { describe, expect, it } from "vitest";
import { addDays, inRange, isDay, parseRange, rangeOf, shortcutOf } from "@/core/date-range";

describe("the shared calendar", () => {
  it("knows a real day", () => {
    expect(isDay("2026-12-16")).toBe(true);
    expect(isDay("2026-02-31")).toBe(false);
    expect(isDay("16/12/2026")).toBe(false);
    expect(isDay(undefined)).toBe(false);
  });
  it("shortcuts count back from today, across a month and a year", () => {
    expect(rangeOf("today", "2026-12-16")).toEqual({ from: "2026-12-16", to: "2026-12-16" });
    expect(rangeOf("yesterday", "2027-01-01")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(rangeOf("7d", "2026-12-16")).toEqual({ from: "2026-12-10", to: "2026-12-16" });
    expect(rangeOf("30d", "2026-12-16")).toEqual({ from: "2026-11-17", to: "2026-12-16" });
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("reads the address: a bad day is dropped, a reversed range is turned round", () => {
    expect(parseRange({ from: "nope", to: "2026-12-16" })).toEqual({ from: null, to: "2026-12-16" });
    expect(parseRange({ from: "2026-12-16", to: "2026-12-01" })).toEqual({ from: "2026-12-01", to: "2026-12-16" });
  });
  it("a day with no date is outside any range, and everything is inside no range", () => {
    expect(inRange(null, { from: "2026-12-01", to: null })).toBe(false);
    expect(inRange(null, { from: null, to: null })).toBe(true);
    expect(inRange("2026-12-05", { from: "2026-12-01", to: "2026-12-10" })).toBe(true);
    expect(inRange("2026-12-11", { from: "2026-12-01", to: "2026-12-10" })).toBe(false);
  });
  it("says which shortcut a range is", () => {
    expect(shortcutOf(rangeOf("7d", "2026-12-16"), "2026-12-16")).toBe("7d");
    expect(shortcutOf({ from: "2026-12-01", to: "2026-12-02" }, "2026-12-16")).toBeNull();
  });
});
