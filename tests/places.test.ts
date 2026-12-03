/**
 * T10 · D173, stage 5a: countries, stores and the page's store. The defaults are the markets (SY and JO on, the rest off), a country is added from the settings and never deleted, a store belongs to a country, a page is linked to a store, every
 * write is audited and is the owner's. Nothing here names a real store or an id.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as string[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void h.audits.push(action) }));

import { MARKETS } from "@/core/naming";
import { CountryInput, DEFAULT_COUNTRIES, StoreInput, checkPlaces, mergeCountries, placeWords, storeCurrency, storeRefusal } from "@/core/places";
import { addCountry, addStore, linkPage, loadPlaces, patchCountry, patchStore } from "@/server/places";

const owner = { type: "user" as const, id: "u1" };
type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;

beforeEach(() => {
  h.audits.length = 0;
  for (const t of [h.db.country, h.db.store, h.db.page]) rows(t).length = 0;
});

describe("the default countries", () => {
  it("come from the markets: SY and JO on, EG SA LY MR off, in the markets' order", () => {
    expect(DEFAULT_COUNTRIES.map((c) => c.key)).toEqual([...MARKETS]);
    expect(DEFAULT_COUNTRIES.filter((c) => c.active).map((c) => c.key)).toEqual(["SY", "JO"]);
    expect(DEFAULT_COUNTRIES.every((c) => c.nameAr && /^[A-Z]{3}$/.test(c.currency))).toBe(true);
  });
  it("the migration writes the same six rows (so the table and the code agree)", () => {
    const sql = fs.readFileSync(path.join(process.cwd(), "prisma/migrations/20261211090000_t10_places/migration.sql"), "utf8");
    for (const c of DEFAULT_COUNTRIES) expect(sql).toContain(`'${c.key}', '${c.nameAr}', '${c.currency}', ${c.active}`);
    expect(sql).toContain('ADD COLUMN "storeKey" TEXT');
    expect(sql).not.toMatch(/DROP|DELETE FROM/);
  });
  it("a database with no rows still shows them; a row that exists wins over its default", () => {
    expect(mergeCountries([])).toEqual([...DEFAULT_COUNTRIES]);
    const merged = mergeCountries([{ key: "EG", nameAr: "مصر", currency: "EGP", active: true, sortOrder: 2 }]);
    expect(merged.find((c) => c.key === "EG")!.active).toBe(true);
    expect(merged).toHaveLength(6);
  });
});

describe("adding", () => {
  it("a new country is written switched on, last in the order; the same code twice is refused", async () => {
    const c = await addCountry({ key: "ae", nameAr: "الإمارات", currency: "aed" }, owner);
    expect(c).toMatchObject({ key: "AE", currency: "AED", active: true, sortOrder: 6 });
    await expect(addCountry({ key: "AE", nameAr: "x", currency: "AED" }, owner)).rejects.toMatchObject({ status: 409 });
    expect(h.audits).toContain("country.add");
    expect((await loadPlaces()).countries).toHaveLength(7);
  });
  it("a bad code, a missing name or a currency that is not three letters is refused with a sentence", () => {
    expect(CountryInput.safeParse({ key: "UAE", nameAr: "x", currency: "AED" }).success).toBe(false);
    expect(CountryInput.safeParse({ key: "AE", nameAr: "", currency: "AED" }).success).toBe(false);
    expect(CountryInput.safeParse({ key: "AE", nameAr: "x", currency: "DIRHAM" }).success).toBe(false);
    expect(CountryInput.safeParse({ key: "AE", nameAr: "x", currency: "AED", extra: 1 }).success).toBe(false);
  });
  it("a default country is switched on and off from the first change (its default becomes its row); nothing is deleted", async () => {
    const c = await patchCountry("eg", { active: true }, owner);
    expect(c).toMatchObject({ key: "EG", active: true, currency: "EGP" });
    expect(rows(h.db.country)).toHaveLength(1);
    expect((await patchCountry("EG", { active: false }, owner)).active).toBe(false);
    await expect(patchCountry("ZZ", { active: true }, owner)).rejects.toMatchObject({ status: 404 });
  });
  it("a store belongs to a country that exists, takes its country's currency when none is written, and its OMS id is kept as data", async () => {
    const st = await addStore({ key: "store-a", name: "متجر أ", countryKey: "jo", omsStoreId: " 77 " }, owner);
    expect(st).toMatchObject({ key: "store-a", countryKey: "JO", currency: "JOD", omsStoreId: "77", active: true });
    await expect(addStore({ key: "store-b", name: "ب", countryKey: "ZZ" }, owner)).rejects.toMatchObject({ status: 400 });
    await expect(addStore({ key: "store-a", name: "ب", countryKey: "JO" }, owner)).rejects.toMatchObject({ status: 409 });
    expect(StoreInput.safeParse({ key: "Bad Key", name: "x", countryKey: "JO" }).success).toBe(false);
    expect(storeCurrency({ countryKey: "SY" }, DEFAULT_COUNTRIES)).toBe("SYP");
    expect(storeRefusal({ countryKey: "ZZ" }, DEFAULT_COUNTRIES)).toContain("ضيفه");
    expect((await patchStore("store-a", { active: false, omsStoreId: null }, owner))).toMatchObject({ active: false, omsStoreId: null });
  });
  it("a page is linked to a store and unlinked again; an unknown page or store is refused", async () => {
    await h.db.page.create({ data: { metaId: "pg-1", name: "صفحة" } });
    await addStore({ key: "store-a", name: "متجر", countryKey: "SY" }, owner);
    await linkPage("pg-1", "store-a", owner);
    expect((await loadPlaces()).pages[0]).toMatchObject({ metaId: "pg-1", storeKey: "store-a" });
    await linkPage("pg-1", null, owner);
    expect((await loadPlaces()).pages[0]!.storeKey).toBeNull();
    await expect(linkPage("nope", "store-a", owner)).rejects.toMatchObject({ status: 404 });
    await expect(linkPage("pg-1", "missing", owner)).rejects.toMatchObject({ status: 400 });
    expect(h.audits).toContain("page.store");
  });
});

describe("checking what a task names (5b uses it)", () => {
  const book = {
    countries: DEFAULT_COUNTRIES,
    stores: [{ key: "store-a", name: "متجر أ", countryKey: "JO", currency: "JOD", omsStoreId: null, active: true }],
    pages: [{ metaId: "pg-1", name: "صفحة 1", storeKey: "store-a" }, { metaId: "pg-2", name: "صفحة 2", storeKey: "other" }, { metaId: "pg-3", name: "صفحة 3", storeKey: null }],
  };
  it("a sound set passes and is cleaned (codes upper-cased, duplicates out)", () => {
    const r = checkPlaces({ countries: ["jo", "JO"], storeKey: "Store-A", pageKeys: ["pg-1", "pg-1", "pg-3"] }, book);
    expect(r).toEqual({ problems: [], issues: [], countries: ["JO"], storeKey: "store-a", pageKeys: ["pg-1", "pg-3"] });
    expect(checkPlaces({}, book)).toEqual({ problems: [], issues: [], countries: undefined, storeKey: undefined, pageKeys: undefined });
    expect(checkPlaces({ storeKey: null }, book).storeKey).toBeNull();
  });
  it("an unknown country, store or page is «ناقص» with where to add it; a store of another country or a page of another store is refused", () => {
    const r = checkPlaces({ countries: ["QA"], storeKey: "none", pageKeys: ["zz"] }, book);
    expect(r.problems.join("|")).toContain("ناقص: البلد «QA»");
    expect(r.problems.join("|")).toContain("ناقص: المتجر «none»");
    expect(r.problems.join("|")).toContain("ناقص: الصفحة «zz»");
    expect(checkPlaces({ countries: ["SY"], storeKey: "store-a" }, book).problems[0]).toContain("مش بين بلدان المهمة");
    expect(checkPlaces({ storeKey: "store-a", pageKeys: ["pg-2"] }, book).problems[0]).toContain("متجر تاني");
    expect(checkPlaces({ countries: ["j1"] }, book).problems[0]).toContain("حرفين");
  });
  it("the badge says the countries and the store, and nothing when a task names neither", () => {
    expect(placeWords({ countries: ["SY", "JO"], storeKey: "store-a" }, book)).toBe("سوريا + الأردن · متجر أ");
    expect(placeWords({ countries: [] }, book)).toBeNull();
    expect(placeWords({ storeKey: "x" }, book)).toBe("x");
  });
});

describe("the repo carries no store, name or id", () => {
  it("the new files hold no digits of an id and no @/token", () => {
    for (const f of ["src/core/places.ts", "src/server/places.ts", "src/components/settings/places-panel.tsx"]) {
      const text = fs.readFileSync(path.join(process.cwd(), f), "utf8");
      expect(text, f).not.toMatch(/\b\d{6,}\b/);
      expect(text, f).not.toMatch(/@[a-z]+\.[a-z]+/);
    }
  });
});
