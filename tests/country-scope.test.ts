/**
 * T11 · D178, PR 1: one country at a time. The pure rules (where a thing belongs, what shows under a choice, one country only), the choice (address > cookie > Syria, only what is offered), the server helper, and that the old market switcher is
 * gone into the header's one. Nothing here changes how a rule runs: a rule of «all» is not skipped whatever country is chosen.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cookie: null as string | null, db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k === "mb_country" && h.cookie !== null ? { value: h.cookie } : undefined) }) }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});

import { GENERAL, chooseCountry, countriesOfPlacement, countsInBadge, countryLabel, countryOptions, marketOfChoice, needsCountry, normalizeChoice, placementOf, placementOfScope, showsIn, singleCountryRefusal, splitByCountry, withCountry } from "@/core/country-scope";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { scopeApplies } from "@/core/sentence-rules";
import { selectedCountry, selectedMarket } from "@/server/country";

const OPTIONS = countryOptions(DEFAULT_COUNTRIES);

describe("where a thing belongs", () => {
  it("one country, «عام», or not placed — never guessed", () => {
    expect(placementOf(["SY"])).toEqual({ kind: "country", key: "SY" });
    expect(placementOf(["sy"])).toEqual({ kind: "country", key: "SY" });
    expect(placementOf(["all"])).toEqual({ kind: "general" });
    expect(placementOf([])).toEqual({ kind: "unset", why: "empty" });
    expect(placementOf(undefined)).toEqual({ kind: "unset", why: "empty" });
    // D222: two countries are a placement of their own («سوريا + الأردن», sorted); «عام» mixed with a country is left as it is: it waits for the owner to decide
    expect(placementOf(["SY", "JO"])).toEqual({ kind: "countries", keys: ["JO", "SY"] });
    expect(placementOf(["jo", "SY", "sy"])).toEqual({ kind: "countries", keys: ["JO", "SY"] });
    expect(countriesOfPlacement(placementOf(["SY", "JO"]))).toEqual(["JO", "SY"]);
    expect(countriesOfPlacement(placementOf(["all"]))).toEqual([]);
    expect(placementOf(["all", "SY"])).toEqual({ kind: "unset", why: "many" });
    expect(placementOf(["SY", "SY"])).toEqual({ kind: "country", key: "SY" });
    expect(needsCountry(placementOf([]))).toBe(true);
  });
  it("a rule: «all» is general, country:XX is that country, a task key follows its task", () => {
    expect(placementOfScope("all")).toEqual({ kind: "general" });
    expect(placementOfScope("country:JO")).toEqual({ kind: "country", key: "JO" });
    expect(placementOfScope("daily-check", { kind: "country", key: "SY" })).toEqual({ kind: "country", key: "SY" });
    expect(placementOfScope("daily-check")).toEqual({ kind: "unset", why: "empty" });
  });
  it("a country shows only its own, «عام» only what is written «عام», what is not placed shows under none", () => {
    const sy = placementOf(["SY"]);
    const gen = placementOf(["all"]);
    const none = placementOf([]);
    expect([showsIn(sy, "SY"), showsIn(sy, "JO"), showsIn(sy, "all")]).toEqual([true, false, false]);
    expect([showsIn(gen, "all"), showsIn(gen, "SY")]).toEqual([true, false]);
    expect([showsIn(none, "SY"), showsIn(none, "all"), showsIn(placementOf(["all", "SY"]), "SY")]).toEqual([false, false, false]);
    // D222: a task of two countries shows under each of them, never under «عام»
    const both = placementOf(["SY", "JO"]);
    expect([showsIn(both, "SY"), showsIn(both, "JO"), showsIn(both, "LB"), showsIn(both, "all")]).toEqual([true, true, false, false]);
    expect([countsInBadge(both, "SY"), countsInBadge(both, "LB"), countsInBadge(both, "all")]).toEqual([true, false, true]);
  });
  it("splits rows into what shows and what waits for a country", () => {
    const rows = [{ k: "a", c: ["SY"] }, { k: "b", c: ["JO"] }, { k: "c", c: ["all"] }, { k: "d", c: [] }, { k: "e", c: ["all", "SY"] }, { k: "f", c: ["SY", "JO"] }];
    const r = splitByCountry(rows, (x) => placementOf(x.c), "SY");
    expect(r.shown.map((x) => x.k)).toEqual(["a", "f"]);
    expect(r.unplaced.map((x) => x.k)).toEqual(["d", "e"]);
    expect(splitByCountry(rows, (x) => placementOf(x.c), GENERAL).shown.map((x) => x.k)).toEqual(["c"]);
  });
  it("«عام» with a country is refused with a clear sentence; one, two countries, «عام» or none are not (D222)", () => {
    expect(singleCountryRefusal(["all", "SY"])).toContain("«عام»");
    expect(singleCountryRefusal(["ALL", "JO", "SY"])).toContain("«عام»");
    for (const ok of [[], ["SY"], ["all"], ["sy", "SY"], ["SY", "JO"], undefined]) expect(singleCountryRefusal(ok as string[] | undefined)).toBeNull();
  });
});

describe("the choice", () => {
  it("offers the active countries then «عام»", () => {
    expect(OPTIONS).toEqual([{ key: "SY", label: "سوريا" }, { key: "JO", label: "الأردن" }, { key: "all", label: "عام" }]);
    expect(countryOptions([...DEFAULT_COUNTRIES, { key: "AE", nameAr: "الإمارات", currency: "AED", active: true, sortOrder: 9 }]).map((o) => o.key)).toEqual(["SY", "JO", "AE", "all"]);
  });
  it("the address beats the cookie, the old ?market= counts as the address, and the first time is Syria", () => {
    expect(chooseCountry({}, OPTIONS)).toBe("SY");
    expect(chooseCountry({ cookie: "JO" }, OPTIONS)).toBe("JO");
    expect(chooseCountry({ cookie: "JO", country: "all" }, OPTIONS)).toBe("all");
    expect(chooseCountry({ cookie: "JO", market: "SY" }, OPTIONS)).toBe("SY");
    expect(chooseCountry({ cookie: "JO", country: "sy", market: "JO" }, OPTIONS)).toBe("SY");
  });
  it("a choice the site does not offer is passed over (a stale cookie never leaves the screen on a country that is off)", () => {
    expect(chooseCountry({ cookie: "EG" }, OPTIONS)).toBe("SY");
    expect(chooseCountry({ country: "ZZ", cookie: "JO" }, OPTIONS)).toBe("JO");
    expect(chooseCountry({ cookie: "garbage" }, OPTIONS)).toBe("SY");
    expect(chooseCountry({}, [{ key: "all", label: "عام" }])).toBe("all");
    expect(normalizeChoice(" ALL ")).toBe("all");
    expect(normalizeChoice("")).toBeNull();
  });
  it("«عام» in the numbers is every market; a country is its own market", () => {
    expect(marketOfChoice("all")).toBeNull();
    expect(marketOfChoice("JO")).toBe("JO");
    expect(countryLabel("all", OPTIONS)).toBe("عام");
    expect(countryLabel("SY", OPTIONS)).toBe("سوريا");
    expect(countryLabel("ZZ", OPTIONS)).toBe("ZZ");
  });
  it("the address keeps the choice and drops the old market", () => {
    expect(withCountry("d=7&market=JO", "SY")).toBe("d=7&country=SY");
    expect(withCountry("country=JO", null)).toBe("");
  });
});

describe("the server helper", () => {
  beforeEach(() => {
    h.cookie = null;
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  });
  it("Syria the first time, the cookie after, the address over both", async () => {
    expect(await selectedCountry()).toBe("SY");
    h.cookie = "JO";
    expect(await selectedCountry()).toBe("JO");
    expect(await selectedCountry({ country: "all" })).toBe("all");
    expect(await selectedCountry({ market: "SY" })).toBe("SY");
  });
  it("a country that is switched off is not offered; one the owner switches on is", async () => {
    h.cookie = "EG";
    expect(await selectedCountry()).toBe("SY");
    await h.db.country.create({ data: { key: "EG", nameAr: "مصر", currency: "EGP", active: true, sortOrder: 2 } });
    expect(await selectedCountry()).toBe("EG");
  });
  it("the numbers read a market: «عام» is none", async () => {
    h.cookie = "all";
    expect(await selectedMarket()).toBeNull();
    h.cookie = "JO";
    expect(await selectedMarket()).toBe("JO");
  });
});

describe("what does not move", () => {
  it("a rule of «all» is not skipped whatever country is chosen: the choice filters what is SHOWN, never what runs", () => {
    for (const countries of [["SY"], ["JO"], ["all"], [], ["SY", "JO"]]) expect(scopeApplies("all", { key: "t", countries })).toBe(true);
  });
  it("the one switcher is in the header, and the old market switcher is gone from every screen", () => {
    const root = process.cwd();
    expect(fs.existsSync(path.join(root, "src/components/numbers/market-switcher.tsx"))).toBe(false);
    const layout = fs.readFileSync(path.join(root, "src/app/(app)/layout.tsx"), "utf8");
    expect(layout).toContain("CountrySwitcher");
    for (const f of ["src/components/ops/ops-sections.tsx", "src/components/dashboard/numbers-tab.tsx", "src/components/numbers/products-screen.tsx", "src/components/numbers/product-screen.tsx", "src/components/ads/ads-screen.tsx", "src/app/(app)/numbers/ops/page.tsx"]) {
      expect(fs.readFileSync(path.join(root, f), "utf8"), f).not.toContain("MarketSwitcher");
    }
  });
  it("no fifth place and no new tab: the navigation file is untouched", () => {
    const nav = fs.readFileSync(path.join(process.cwd(), "src/lib/nav.ts"), "utf8");
    expect(nav).not.toMatch(/country|بلد/i);
  });
});
