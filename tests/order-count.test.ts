/** D359 · what counts as a new order, what leaves the owner's numbers (a campaign that is not his), and the country a person chose last. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_NOT_COUNTED, breakdownOf, leavesTheCount, notCountedFrom } from "@/core/order-count";
import { isOursSpend, parseHiddenCampaigns, withHiddenCampaign } from "@/core/not-ours";
import { chooseCountry } from "@/core/country-scope";

const o = (status: string, rejectionReason: string | null = null, day = "2026-12-16", method = "ad_id") => ({ status, rejectionReason, day, method });

describe("what is a new order", () => {
  it("the starting list is the duplicate; an empty list counts everything; a bad value is the starting list", () => {
    expect([...notCountedFrom(undefined)]).toEqual([...DEFAULT_NOT_COUNTED]);
    expect([...notCountedFrom("x")]).toEqual(["DUPLICATE_ORDER"]);
    expect(notCountedFrom([]).size).toBe(0);
    expect([...notCountedFrom(["NO_ANSWER", "not a code", 7, "FAKE_ORDER"])]).toEqual(["NO_ANSWER", "FAKE_ORDER"]);
  });
  it("only a CANCELLED order with a listed reason leaves; a live order with the same reason, or another refusal, stays", () => {
    const set = notCountedFrom(undefined);
    expect(leavesTheCount(o("canceled", "DUPLICATE_ORDER"), set)).toBe(true);
    expect(leavesTheCount(o("confirmed", "DUPLICATE_ORDER"), set)).toBe(false);
    expect(leavesTheCount(o("canceled", "NO_ANSWER"), set)).toBe(false);
    expect(leavesTheCount(o("canceled", null), set)).toBe(false);
  });
  it("the breakdown adds up: came = counted + left; the counted ones by state and by day; pushed tallies are said", () => {
    const rows = [o("new"), o("confirmed"), o("confirmed", null, "2026-12-17"), o("canceled", "DUPLICATE_ORDER"), o("canceled", "DUPLICATE_ORDER", "2026-12-17"), o("canceled", "NO_ANSWER"), o("delivered", null, "2026-12-17", "mcp")];
    const b = breakdownOf(rows, notCountedFrom(undefined), ["2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(b.came).toBe(7);
    expect(b.counted).toBe(5);
    expect(b.left).toEqual([{ code: "DUPLICATE_ORDER", count: 2 }]);
    expect(b.came).toBe(b.counted + b.left.reduce((n, x) => n + x.count, 0));
    expect(b.byState).toEqual({ new: 1, confirmed: 2, shipped: 0, delivered: 1, returned: 0, canceled: 1 });
    expect(b.pushed).toBe(1);
    expect(b.perDay).toEqual([{ day: "2026-12-16", counted: 3 }, { day: "2026-12-17", counted: 2 }, { day: "2026-12-18", counted: 0 }]);
  });
  it("with an empty list nothing leaves", () => {
    expect(breakdownOf([o("canceled", "DUPLICATE_ORDER")], new Set(), ["2026-12-16"]).counted).toBe(1);
  });
});

describe("campaigns that are not the owner's", () => {
  it("the list keeps only Meta campaign ids, each once, and putting one back removes it", () => {
    expect(parseHiddenCampaigns(["1234567890", "1234567890", "abc", 5, "act_123456"])).toEqual(["1234567890"]);
    expect(withHiddenCampaign(["1234567890"], "9876543210", true)).toEqual(["1234567890", "9876543210"]);
    expect(withHiddenCampaign(["1234567890", "9876543210"], "1234567890", false)).toEqual(["9876543210"]);
    expect(withHiddenCampaign([], "x", true)).toEqual([]);
  });
  it("a row is the owner's unless its campaign or its account was taken off; the part of an account no ad explains follows the account", () => {
    const off = { campaigns: new Set(["111111"]), accounts: new Set(["act_999999"]) };
    const acct = new Map([["222222", "act_999999"], ["333333", "act_100000"], ["111111", "act_100000"]]);
    expect(isOursSpend({ objectId: "111111" }, off, acct)).toBe(false);
    expect(isOursSpend({ objectId: "222222" }, off, acct)).toBe(false);
    expect(isOursSpend({ objectId: "333333" }, off, acct)).toBe(true);
    expect(isOursSpend({ objectId: "residual:act_999999" }, off, acct)).toBe(false);
    expect(isOursSpend({ objectId: "residual:act_100000" }, off, acct)).toBe(true);
    expect(isOursSpend({ objectId: "act_999999" }, off, acct)).toBe(false);
    // an object the structure never saw has no account to judge by: it stays (it is said by name, never dropped silently)
    expect(isOursSpend({ objectId: "777777" }, off, acct)).toBe(true);
  });
});

describe("the country a person chose last", () => {
  const OPTIONS = [{ key: "SY", label: "سوريا" }, { key: "JO", label: "الأردن" }, { key: "all", label: "عام" }];
  it("the address, then the person's saved choice, then this device's cookie, then Syria", () => {
    expect(chooseCountry({ country: "JO", saved: "SY", cookie: "SY" }, OPTIONS)).toBe("JO");
    expect(chooseCountry({ saved: "JO", cookie: "SY" }, OPTIONS)).toBe("JO");
    expect(chooseCountry({ saved: null, cookie: "JO" }, OPTIONS)).toBe("JO");
    expect(chooseCountry({}, OPTIONS)).toBe("SY");
    // a saved country the site no longer offers is passed over
    expect(chooseCountry({ saved: "EG", cookie: "JO" }, OPTIONS)).toBe("JO");
  });
});

describe("the numbers read these rules", () => {
  it("the numbers leave the cancelled copies and the campaigns that are not his, and the coverage does not wait for a hidden account", () => {
    const src = readFileSync("src/lib/numbers-view.ts", "utf8");
    expect(src).toContain('getSetting("numbers.not_counted")');
    expect(src).toContain("!leavesTheCount(o, notCounted)");
    expect(src).toContain("isOursSpend(r, notOurs, accountOfCampaign)");
    expect(src).toContain("!hidden.has(a.metaId)");
  });
  it("the country the numbers open on is read from the person's saved choice before the cookie", () => {
    expect(readFileSync("src/server/country.ts", "utf8")).toContain("loadLastCountry");
    expect(readFileSync("src/components/shell/country-switcher.tsx", "utf8")).toContain("/api/me/country");
  });
});

vi.mock("@/server/db", () => ({
  db: {
    attributedOrder: {
      findMany: async () => [
        { createdAtOms: new Date("2026-12-16T09:00:00Z"), status: "confirmed", rejectionReason: null, method: "ad_id" },
        { createdAtOms: new Date("2026-12-16T10:00:00Z"), status: "canceled", rejectionReason: "DUPLICATE_ORDER", method: "ad_id" },
        { createdAtOms: new Date("2026-12-16T22:30:00Z"), status: "new", rejectionReason: null, method: "ad_id" },
      ],
      count: async () => 2,
    },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async () => ["DUPLICATE_ORDER"] }));

describe("the breakdown the numbers page shows", () => {
  it("reads one window: the orders that came (with the fake ones), what left, what counts, and the day by Amman time", async () => {
    const { loadOrderBreakdown } = await import("@/server/order-breakdown");
    const b = await loadOrderBreakdown({ from: "2026-12-16", to: "2026-12-17" }, "SY");
    expect(b.days).toBe(2);
    expect(b.fake).toBe(2);
    expect(b.came).toBe(3);
    expect(b.counted).toBe(2);
    expect(b.left).toEqual([{ code: "DUPLICATE_ORDER", count: 1 }]);
    // 22:30 UTC is 01:30 the next day in Amman
    expect(b.perDay).toEqual([{ day: "2026-12-16", counted: 1 }, { day: "2026-12-17", counted: 1 }]);
  });
});
