/**
 * T11 · D188, PR 5: the suggestion of a market for a campaign or a product that has none. Pure and only a suggestion: a token in the name first, then the ad account's market; two countries in a name, or nothing, is no suggestion.
 */
import { describe, expect, it } from "vitest";
import { marketTokens, suggestMarket, suggestProductMarket } from "@/core/market-suggest";

const known = ["SY", "JO", "LB"];

describe("the suggestion from a name", () => {
  it("a token _SY_ / _JO_ (or between dashes, spaces, the ends) is the market", () => {
    expect(suggestMarket({ name: "ABC_SY_scale_01", known })).toEqual({ market: "SY", source: "name" });
    expect(suggestMarket({ name: "ترافل _JO_ تجربة", known })).toEqual({ market: "JO", source: "name" });
    expect(suggestMarket({ name: "JO-launch", known })).toEqual({ market: "JO", source: "name" });
    expect(suggestMarket({ name: "launch-LB", known })).toEqual({ market: "LB", source: "name" });
  });
  it("the name beats the account", () => {
    expect(suggestMarket({ name: "X_JO_1", accountMarket: "SY", known })).toEqual({ market: "JO", source: "name" });
  });
  it("no token: the ad account's market; no account market: null", () => {
    expect(suggestMarket({ name: "حملة قديمة", accountMarket: "SY", known })).toEqual({ market: "SY", source: "account" });
    expect(suggestMarket({ name: "حملة قديمة", accountMarket: "jo", known })).toEqual({ market: "JO", source: "account" });
    expect(suggestMarket({ name: "حملة قديمة", accountMarket: null, known })).toBeNull();
    expect(suggestMarket({ name: "حملة قديمة", known })).toBeNull();
  });
  it("both countries in one name is ambiguous: null, even with an account market", () => {
    expect(suggestMarket({ name: "X_SY_JO_1", accountMarket: "SY", known })).toBeNull();
    expect(suggestMarket({ name: "SY and JO", known })).toBeNull();
    expect(marketTokens("A_SY_B_JO", known).sort()).toEqual(["JO", "SY"]);
  });
  it("what is not a token is not a match: a code inside a word, lower case, a country the site does not know", () => {
    for (const name of ["SYRIA_launch", "JORDAN", "prosy_a", "x_sy_y", "X_QQ_1", "ASYJO1", "A1_SY2"]) expect(suggestMarket({ name, known })).toBeNull();
  });
});

describe("the suggestion for a product", () => {
  it("reads its name, code and campaigns together; two countries anywhere is ambiguous", () => {
    expect(suggestProductMarket({ code: "TRF", name: "ترافل", campaignNames: ["TRF_JO_a", "TRF_JO_b"], accountMarkets: [], known })).toEqual({ market: "JO", source: "name" });
    expect(suggestProductMarket({ code: "TRF", name: "ترافل", campaignNames: ["TRF_JO_a", "TRF_SY_b"], accountMarkets: ["SY"], known })).toBeNull();
  });
  it("the account market is used only when every account of its campaigns agrees on one", () => {
    expect(suggestProductMarket({ code: "TRF", name: "ترافل", campaignNames: ["قديمة"], accountMarkets: ["SY", "sy", null], known })).toEqual({ market: "SY", source: "account" });
    expect(suggestProductMarket({ code: "TRF", name: "ترافل", campaignNames: ["قديمة"], accountMarkets: ["SY", "JO"], known })).toBeNull();
    expect(suggestProductMarket({ code: "TRF", name: "ترافل", campaignNames: [], accountMarkets: [], known })).toBeNull();
  });
});
