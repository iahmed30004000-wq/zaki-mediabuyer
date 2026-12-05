/**
 * COUNTRIES, STORES AND THEIR PAGES, the server half (T10 · D173; the rules are src/core/places.ts). The owner adds a country, a store of it and links a page to the store from «الإعدادات ← متقدّم ← البلدان والمتاجر».
 * A country is never deleted (it is switched off), and a store is never deleted while a page or a task points at it (it is switched off). Every write is audited. No id of a store is in the repo: it is written here.
 */
import { cache } from "react";
import { CountryInput, CountryPatch, StoreInput, StorePatch, mergeCountries, storeCurrency, storeRefusal, type CountryRow, type PlacesBook, type StoreRow } from "@/core/places";
import { audit, type Actor } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";

const toCountry = (r: { key: string; nameAr: string; currency: string; active: boolean; sortOrder: number }): CountryRow => ({ key: r.key, nameAr: r.nameAr, currency: r.currency, active: r.active, sortOrder: r.sortOrder });
const toStore = (r: { key: string; name: string; countryKey: string; currency: string; omsStoreId: string | null; active: boolean }): StoreRow => ({ key: r.key, name: r.name, countryKey: r.countryKey, currency: r.currency, omsStoreId: r.omsStoreId, active: r.active });

export interface PlacesView extends PlacesBook {
  countries: CountryRow[];
  stores: StoreRow[];
  pages: { metaId: string; name: string; code: string | null; storeKey: string | null }[];
}

/** Everything the screen and the tasks check against: the countries (with the defaults under them), the stores and the pages. */
/**
 * D201: read once per request (the header, the country and the page each read the three tables: 3–4 times on every page). A write made here, or by `/api/pages`, moves `epoch` (part of the key), so a read after a
 * write in the same request is a new read.
 */
let epoch = 0;
export const placesChanged = () => void epoch++;

/** D218: a country, a store or a page link changed — the campaigns the names do not place are placed again (a failure never fails the owner's save; the next sync does it). Loaded late: `market-links` reads the places too. */
const replace = () => void import("./market-links").then((m) => m.relinkCampaigns()).catch(() => undefined);
const readOnce = cache((_epoch: number) => placesOfRequest());
export const loadPlaces = (): Promise<PlacesView> => readOnce(epoch);

async function placesOfRequest(): Promise<PlacesView> {
  const [countries, stores, pages] = await Promise.all([
    db.country.findMany({ orderBy: { sortOrder: "asc" } }).catch(() => []),
    db.store.findMany({ orderBy: { createdAt: "asc" } }).catch(() => []),
    db.page.findMany({ orderBy: { name: "asc" } }).catch(() => []),
  ]);
  return {
    countries: mergeCountries(countries.map(toCountry)),
    stores: stores.map(toStore),
    pages: pages.map((p) => ({ metaId: p.metaId, name: p.name, code: p.code ?? null, storeKey: (p as { storeKey?: string | null }).storeKey ?? null })),
  };
}

const bad = (e: { issues: { message: string }[] }): never => {
  throw new HttpError(400, e.issues[0]?.message ?? "في خانة ناقصة");
};

export async function addCountry(body: unknown, actor: Actor): Promise<CountryRow> {
  const parsed = CountryInput.safeParse(body);
  if (!parsed.success) return bad(parsed.error);
  const have = (await loadPlaces()).countries;
  if (have.some((c) => c.key === parsed.data.key)) throw new HttpError(409, `البلد ${parsed.data.key} موجود — عدّله بدل ما تضيفه`);
  const order = have.reduce((n, c) => Math.max(n, c.sortOrder), -1) + 1;
  const row = await db.country.create({ data: { key: parsed.data.key, nameAr: parsed.data.nameAr, currency: parsed.data.currency, active: parsed.data.active ?? true, sortOrder: order } });
  placesChanged();
  replace();
  await audit(actor, "country.add", { type: "country", id: row.key }, { after: { key: row.key, active: row.active } });
  return toCountry(row);
}

/** A default market that has no row yet is written the first time it is changed (its default is the row it starts from). */
export async function patchCountry(key: string, body: unknown, actor: Actor): Promise<CountryRow> {
  const parsed = CountryPatch.safeParse(body);
  if (!parsed.success) return bad(parsed.error);
  const k = key.toUpperCase();
  const current = (await loadPlaces()).countries.find((c) => c.key === k);
  if (!current) throw new HttpError(404, `ما في بلد اسمه ${k}`);
  const next = { ...current, ...parsed.data };
  const row = await db.country.upsert({
    where: { key: k },
    create: { key: k, nameAr: next.nameAr, currency: next.currency, active: next.active, sortOrder: next.sortOrder },
    update: parsed.data,
  });
  placesChanged();
  replace();
  await audit(actor, "country.update", { type: "country", id: k }, { before: { active: current.active, currency: current.currency }, after: { active: row.active, currency: row.currency } });
  return toCountry(row);
}

export async function addStore(body: unknown, actor: Actor): Promise<StoreRow> {
  const parsed = StoreInput.safeParse(body);
  if (!parsed.success) return bad(parsed.error);
  const book = await loadPlaces();
  if (book.stores.some((s) => s.key === parsed.data.key)) throw new HttpError(409, `المتجر ${parsed.data.key} موجود`);
  const refusal = storeRefusal(parsed.data, book.countries);
  if (refusal) throw new HttpError(400, refusal);
  const currency = storeCurrency(parsed.data, book.countries);
  if (!currency) throw new HttpError(400, "العملة ناقصة");
  const row = await db.store.create({ data: { key: parsed.data.key, name: parsed.data.name, countryKey: parsed.data.countryKey, currency, omsStoreId: parsed.data.omsStoreId?.trim() || null, active: parsed.data.active ?? true } });
  placesChanged();
  replace();
  await audit(actor, "store.add", { type: "store", id: row.key }, { after: { key: row.key, country: row.countryKey } });
  return toStore(row);
}

export async function patchStore(key: string, body: unknown, actor: Actor): Promise<StoreRow> {
  const parsed = StorePatch.safeParse(body);
  if (!parsed.success) return bad(parsed.error);
  const book = await loadPlaces();
  const current = book.stores.find((s) => s.key === key);
  if (!current) throw new HttpError(404, `ما في متجر اسمه ${key}`);
  if (parsed.data.countryKey) {
    const refusal = storeRefusal({ countryKey: parsed.data.countryKey }, book.countries);
    if (refusal) throw new HttpError(400, refusal);
  }
  const data = { ...parsed.data, ...(parsed.data.omsStoreId !== undefined ? { omsStoreId: parsed.data.omsStoreId?.trim() || null } : {}) };
  const row = await db.store.update({ where: { key }, data });
  placesChanged();
  replace();
  await audit(actor, "store.update", { type: "store", id: key }, { before: { active: current.active, country: current.countryKey }, after: { active: row.active, country: row.countryKey } });
  return toStore(row);
}

/** Links a page to a store (or unlinks it with `null`). The page must exist; the store must exist. */
export async function linkPage(metaId: string, storeKey: string | null, actor: Actor): Promise<void> {
  const page = await db.page.findUnique({ where: { metaId } });
  if (!page) throw new HttpError(404, "الصفحة مش موجودة");
  if (storeKey !== null) {
    const store = await db.store.findUnique({ where: { key: storeKey } });
    if (!store) throw new HttpError(400, `المتجر «${storeKey}» مش مضاف`);
  }
  await db.page.update({ where: { metaId }, data: { storeKey } });
  placesChanged();
  replace();
  await audit(actor, "page.store", { type: "page", id: metaId }, { before: { storeKey: (page as { storeKey?: string | null }).storeKey ?? null }, after: { storeKey } });
}
