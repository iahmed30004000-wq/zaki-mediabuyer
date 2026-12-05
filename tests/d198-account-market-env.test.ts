/** D198 · the market of an ad account from what it targets, and «بريد المالك» saved from the site counting as OWNER_EMAIL. */
import { describe, expect, it, vi } from "vitest";
import { countriesOfTargeting, marketOfAccount } from "@/core/account-market";
import { envProblems } from "@/core/env-check";
import { INSIGHT_FIELDS, ADSET_FIELDS } from "@/meta/read";
import { productFromNames } from "@/core/naming";

describe("countriesOfTargeting", () => {
  it("reads geo_locations.countries, upper-cased, only the markets the site works with", () => {
    expect(countriesOfTargeting({ geo_locations: { countries: ["sy", "US"] } })).toEqual(["SY"]);
    expect(countriesOfTargeting({ geo_locations: { countries: ["SY", "JO", "SY"] } })).toEqual(["SY", "JO"]);
  });
  it("anything else is no country (it never throws)", () => {
    for (const t of [null, undefined, {}, { geo_locations: {} }, { geo_locations: { countries: "SY" } }, "x", 3]) expect(countriesOfTargeting(t)).toEqual([]);
  });
});

describe("marketOfAccount", () => {
  it("a clear majority of single-country ad sets wins (geo first)", () => {
    expect(marketOfAccount({ geo: [["SY"], ["SY"], ["SY"], ["JO"]], names: [] })).toMatchObject({ market: "SY", via: "geo" });
  });
  it("a split account is not guessed", () => {
    expect(marketOfAccount({ geo: [["SY"], ["JO"]], names: [] }).market).toBeNull();
  });
  it("an ad set that targets several countries says nothing", () => {
    expect(marketOfAccount({ geo: [["SY", "JO"], ["SY", "JO"]], names: [] }).market).toBeNull();
  });
  it("no geo: the markets the campaign names say", () => {
    expect(marketOfAccount({ geo: [], names: ["JO", "JO", null, "JO"] })).toMatchObject({ market: "JO", via: "name" });
  });
  it("nothing at all → none", () => {
    expect(marketOfAccount({ geo: [], names: [] })).toMatchObject({ market: null, via: null });
  });
});

describe("envProblems and the saved owner email", () => {
  const good = { DATABASE_URL: "postgres://x", AUTH_SECRET: "a".repeat(32), ENCRYPTION_KEY: "b".repeat(32), APP_URL: "https://x.io", STORAGE_DIR: "/data" };
  it("OWNER_EMAIL missing is said as before", () => {
    expect(envProblems(good, true).map((p) => p.name)).toEqual(["OWNER_EMAIL"]);
    expect(envProblems(good, true, { ownerEmail: null }).map((p) => p.name)).toEqual(["OWNER_EMAIL"]);
  });
  it("a clean address saved from the site answers it", () => {
    expect(envProblems(good, true, { ownerEmail: "Owner@Example.com " })).toEqual([]);
  });
  it("a saved text that is not an address does not", () => {
    expect(envProblems(good, true, { ownerEmail: "not-an-email" }).map((p) => p.name)).toEqual(["OWNER_EMAIL"]);
  });
  it("the server's own value still counts, and other problems are still said", () => {
    expect(envProblems({ ...good, OWNER_EMAIL: "a@b.co" }, true)).toEqual([]);
    expect(envProblems({ ...good, AUTH_SECRET: "short" }, true, { ownerEmail: "a@b.co" }).map((p) => p.name)).toEqual(["AUTH_SECRET"]);
  });
});

describe("the server's answer reads the site's setting", () => {
  it("envProblems() on the server: the saved address wins over a missing OWNER_EMAIL; a database that cannot answer leaves the server's value", async () => {
    vi.resetModules();
    const saved: { v: unknown } = { v: "owner@site.io" };
    vi.doMock("@/server/settings", () => ({ getSetting: async () => (saved.v instanceof Error ? Promise.reject(saved.v) : saved.v) }));
    const keep = { ...process.env };
    Object.assign(process.env, { NODE_ENV: "production", DATABASE_URL: "postgres://x", AUTH_SECRET: "a".repeat(32), ENCRYPTION_KEY: "b".repeat(32), APP_URL: "https://x.io", STORAGE_DIR: "/data" });
    delete process.env.OWNER_EMAIL;
    try {
      const { envProblems: onServer } = await import("@/server/env");
      expect(await onServer()).toEqual([]);
      saved.v = null;
      expect((await onServer()).map((p) => p.name)).toEqual(["OWNER_EMAIL"]);
      saved.v = new Error("db down");
      expect((await onServer()).map((p) => p.name)).toEqual(["OWNER_EMAIL"]);
    } finally {
      process.env = keep;
      vi.doUnmock("@/server/settings");
      vi.resetModules();
    }
  });
});

describe("what is asked of Meta", () => {
  it("the insights name the ad, the ad set and the campaign (documented AdsInsights fields: ad_name · adset_name · campaign_name)", () => {
    for (const f of ["ad_name", "adset_name", "campaign_name", "ad_id", "adset_id", "campaign_id"]) expect(INSIGHT_FIELDS.split(",")).toContain(f);
  });
  it("the ad sets bring their targeting (the field the launch checks already read back)", () => {
    expect(ADSET_FIELDS.split(",")).toContain("targeting");
  });
});

describe("productFromNames", () => {
  const products = [{ code: "TIN01", name: "قطرة طنين الأذن", aliases: ["طنين"] }, { code: "TRF01", name: "ماء الكمأة", aliases: ["كمأة"] }];
  it("the first name that says a product wins; an exact campaign name wins over aliases", () => {
    expect(productFromNames(["حملة 1", "مجموعة كمأة", "إعلان طنين"], products)).toMatchObject({ code: "TRF01" });
    expect(productFromNames(["SY_TIN01_WEB_TEST_261026_C01", "كمأة"], products)).toMatchObject({ code: "TIN01", via: "name" });
  });
  it("none says → null; empty and missing names are skipped", () => {
    expect(productFromNames(["حملة 1", null, undefined, ""], products)).toBeNull();
  });
});
