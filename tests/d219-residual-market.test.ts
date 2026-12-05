import { describe, expect, it } from "vitest";
import { spendRowMarket } from "@/core/market-link";

describe("D219 · the country of a spend row", () => {
  const accounts = new Map<string, string | null>([["act_1", "JO"], ["act_2", null]]);
  it("a row with a campaign is the campaign's country, even when it has none", () => {
    expect(spendRowMarket({ market: "SY" }, "123", accounts)).toBe("SY");
    expect(spendRowMarket({ market: null }, "123", accounts)).toBeNull();
  });
  it("the part of an account's day no ad explains is the account's country", () => {
    expect(spendRowMarket(undefined, "residual:act_1", accounts)).toBe("JO");
  });
  it("an account with no country, an unknown account, and an ad the structure never saw stay unlinked", () => {
    expect(spendRowMarket(undefined, "residual:act_2", accounts)).toBeNull();
    expect(spendRowMarket(undefined, "residual:act_9", accounts)).toBeNull();
    expect(spendRowMarket(undefined, "120000001", accounts)).toBeNull();
  });
});
