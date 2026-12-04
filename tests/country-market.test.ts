/**
 * T11 · D182, PR 5: products, videos, numbers and ads follow the header's country through the product's MARKET (src/core/markets.ts, P11 — not a second logic). «عام» in the numbers family is every market; a country is its own market, even one
 * the numbers' fixed list does not know (never «every market»); a thing whose market nobody knows is counted and listed, not shown under a country by a guess and not dropped.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cookie: null as string | null, db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k === "mb_country" && h.cookie !== null ? { value: h.cookie } : undefined) }) }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});

import { marketShows } from "@/core/country-scope";
import { isMarket, isMarketCode } from "@/core/markets";
import { boardOf, type BoardData, type BoardProduct } from "@/lib/videos-board";
import { productHomeMarkets, selectedMarket } from "@/server/country";

describe("a market is a country", () => {
  it("any two-letter code is a market code; «عام» and junk are not", () => {
    expect(isMarketCode("AE")).toBe(true);
    expect(isMarketCode("SY")).toBe(true);
    expect([isMarketCode("all"), isMarketCode("ae"), isMarketCode(""), isMarketCode(null), isMarketCode("SYR")]).toEqual([false, false, false, false, false]);
    // the fixed list of the naming code is not touched
    expect(isMarket("AE")).toBe(false);
    expect(isMarket("SY")).toBe(true);
  });
  it("a thing shows under its market's country; «عام» is every market; an unknown market is unplaced", () => {
    expect(marketShows("SY", "SY")).toBe("shown");
    expect(marketShows("JO", "SY")).toBe("other");
    expect(marketShows(null, "SY")).toBe("unplaced");
    expect(marketShows(undefined, "JO")).toBe("unplaced");
    expect(marketShows("JO", "all")).toBe("shown");
    expect(marketShows(null, "all")).toBe("shown");
  });
});

describe("the numbers read the chosen market, whatever its code", () => {
  beforeEach(async () => {
    h.cookie = null;
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.country.create({ data: { key: "SY", nameAr: "سوريا", currency: "SYP", active: true, sortOrder: 1 } });
    await h.db.country.create({ data: { key: "AE", nameAr: "الإمارات", currency: "AED", active: true, sortOrder: 5 } });
  });
  it("a country the owner added reaches the numbers as itself, not as «every market»", async () => {
    h.cookie = "AE";
    expect(await selectedMarket()).toBe("AE");
    h.cookie = "all";
    expect(await selectedMarket()).toBeNull();
    h.cookie = null;
    expect(await selectedMarket()).toBe("SY");
  });
});

describe("a product's home market (one road with the numbers: markets.ts)", () => {
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await h.db.productEconomics.create({ data: { productCode: "p-one", market: "SY" } });
    await h.db.productEconomics.create({ data: { productCode: "p-seen", market: "SY" } });
    await h.db.productEconomics.create({ data: { productCode: "p-split", market: "SY" } });
    await h.db.productEconomics.create({ data: { productCode: "p-lost", market: "EG" } });
    await h.db.adAccount.create({ data: { id: "a1", metaId: "act1", name: "حساب", market: "JO", currency: "USD" } });
    await h.db.campaign.create({ data: { metaId: "c1", name: "ح1", productCode: "p-seen", parsedMarket: null, accountId: "a1", account: { market: "JO" } } });
    await h.db.attributedOrder.create({ data: { productCode: "p-split", market: "SY", isFake: false } });
    await h.db.attributedOrder.create({ data: { productCode: "p-split", market: "JO", isFake: false } });
    await h.db.attributedOrder.create({ data: { productCode: "p-lost", market: "AE", isFake: false } });
    await h.db.attributedOrder.create({ data: { productCode: "p-lost", market: "LY", isFake: false } });
  });
  it("the market it was seen in, else the one written on it; a product in two markets keeps its written one; one with none of them is not placed", async () => {
    const m = await productHomeMarkets();
    expect(m.get("p-one")).toBe("SY");
    expect(m.get("p-split")).toBe("SY");
    expect(m.get("p-lost")).toBeNull();
  });
});

describe("the videos' board under a country", () => {
  const prod = (code: string, count: number, winners: number): BoardProduct =>
    ({ code, name: code, bank: { count } as never, minSpend: null, minSpendFrom: null, breakeven: null, winners: Array(winners).fill({}) as never, learning: [], rest: [], tiredCount: 1, requests: [{ status: "asked" }, { status: "uploaded" }] as never }) as BoardProduct;
  const data = { demo: false, today: "2026-12-03", target: null, typedMinSpend: null, hermes: { api: false, chat: false }, products: [prod("a", 10, 2), prod("b", 4, 1)], totals: { videos: 14, winners: 3, tired: 2, openRequests: 2 } } as BoardData;
  it("keeps the products of the country and works its totals out again", () => {
    const r = boardOf(data, (c) => c === "a");
    expect(r.products.map((p) => p.code)).toEqual(["a"]);
    expect(r.totals).toEqual({ videos: 10, winners: 2, tired: 1, openRequests: 1 });
    expect(boardOf(data, () => true).totals).toEqual({ videos: 14, winners: 3, tired: 2, openRequests: 2 });
    expect(boardOf(data, () => false).products).toEqual([]);
  });
});
