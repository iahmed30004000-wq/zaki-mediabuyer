/**
 * THE CHOSEN COUNTRY, the server half (T11 · D178; the rules are src/core/country-scope.ts). One road for every screen: the address (`?country=` · the old `?market=`), then the cookie `mb_country`, then Syria; only a country the settings
 * hold as active (or «عام») is offered. A screen that filters by country calls `selectedCountry(searchParams)`; the numbers call `selectedMarket(searchParams)`.
 */
import { cookies } from "next/headers";
import { COUNTRY_COOKIE, chooseCountry, countryOptions, marketOfChoice, type CountryOption } from "@/core/country-scope";
import { isMarket } from "@/core/markets";
import type { Market } from "@/core/naming";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { isDemo } from "@/core/readiness";
import { loadPlaces } from "./places";

/** The choices of the switcher: the active countries (the defaults while the table says nothing), then «عام». */
export async function countryChoices(): Promise<CountryOption[]> {
  const countries = isDemo(process.env) ? [...DEFAULT_COUNTRIES] : (await loadPlaces().catch(() => null))?.countries ?? [...DEFAULT_COUNTRIES];
  return countryOptions(countries);
}

/** The cookie as the browser sent it (null when there is none, or outside a request). */
export async function countryCookie(): Promise<string | null> {
  try {
    return (await cookies()).get(COUNTRY_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

export async function selectedCountry(search: { country?: string; market?: string } = {}): Promise<string> {
  const [options, cookie] = await Promise.all([countryChoices(), countryCookie()]);
  return chooseCountry({ country: search.country, market: search.market, cookie }, options);
}

/** The market the numbers read: null = every market («عام»). */
export async function selectedMarket(search: { country?: string; market?: string } = {}): Promise<Market | null> {
  const m = marketOfChoice(await selectedCountry(search));
  return isMarket(m) ? m : null;
}
