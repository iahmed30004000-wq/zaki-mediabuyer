/**
 * THE CHOSEN COUNTRY, the server half (T11 · D178; the rules are src/core/country-scope.ts). One road for every screen: the address (`?country=` · the old `?market=`), then the cookie `mb_country`, then Syria; only a country the settings
 * hold as active (or «عام») is offered. A screen that filters by country calls `selectedCountry(searchParams)`; the numbers call `selectedMarket(searchParams)`.
 */
import { cache } from "react";
import { cookies } from "next/headers";
import { COUNTRY_COOKIE, chooseCountry, countryOptions, marketOfChoice, placementOf, type CountryOption, type Placement } from "@/core/country-scope";
import { campaignMarket, isMarketCode, productMarkets } from "@/core/markets";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { isDemo } from "@/core/readiness";
import { db } from "./db";
import { loadPlaces } from "./places";
import { getSetting } from "./settings";
import { currentCaller } from "./auth";
import { loadLastCountry } from "./country-last";

/** The choices of the switcher: the active countries (the defaults while the table says nothing), then «عام». */
export const countryChoices = cache(choicesOfRequest);

async function choicesOfRequest(): Promise<CountryOption[]> {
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

/** D201: once per request and per (country, market) asked (the header and the page both asked) — the key is the two strings, not the object. */
const chosenOnce = cache(async (country: string | undefined, market: string | undefined): Promise<string> => {
  const [options, cookie] = await Promise.all([countryChoices(), countryCookie()]);
  // D359: the last country this person chose (on any device) comes before the cookie of this one; with an address that already says it, nothing is read
  const saved = country || market ? null : await currentCaller().then((me) => (me && !me.demo ? loadLastCountry(me.id) : null)).catch(() => null);
  return chooseCountry({ country, market, saved, cookie }, options);
});

export async function selectedCountry(search: { country?: string; market?: string } = {}): Promise<string> {
  return chosenOnce(typeof search.country === "string" ? search.country : undefined, typeof search.market === "string" ? search.market : undefined);
}

/** The market the numbers read: null = every market («عام»). */
export async function selectedMarket(search: { country?: string; market?: string } = {}): Promise<string | null> {
  const m = marketOfChoice(await selectedCountry(search));
  return isMarketCode(m) ? m : null;
}

/** Where each task (job key) belongs, for the rows that take their country from their task: approvals, requests, runs, rules. Every job is in (put away or merged ones too: what they asked is still read). Empty in the demo. */
export const jobPlacements = cache(placementsOfRequest);

/** D201: once per request (the red number, the list and the office each read every task's countries). */
async function placementsOfRequest(): Promise<Map<string, Placement>> {
  if (isDemo(process.env)) return new Map();
  const rows = await db.workflow.findMany({ select: { key: true, countries: true } });
  return new Map(rows.map((r) => [r.key, placementOf(r.countries)]));
}

/**
 * The home market of every product (T11 · D182): what the product's own line in the numbers says (P11, `markets.ts`: the one market it was seen in, else the one written on it). A video takes its product's. Nothing is guessed: a product in
 * two markets with no home is null. Empty in the demo.
 */
export async function productHomeMarkets(): Promise<Map<string, string | null>> {
  if (isDemo(process.env)) return new Map();
  const [econ, campaigns, orders, confirmed] = await Promise.all([
    db.productEconomics.findMany({ select: { productCode: true, market: true } }),
    db.campaign.findMany({ select: { productCode: true, parsedMarket: true, account: { select: { market: true } } } }),
    db.attributedOrder.groupBy({ by: ["productCode", "market"], where: { isFake: false }, _count: { _all: true } }),
    // T11 · D188: a market the owner confirmed for a product nobody could place
    getSetting("country.product_markets").catch(() => ({}) as Record<string, string>),
  ]);
  const seen = [...campaigns.map((c) => ({ code: c.productCode, market: campaignMarket(c.parsedMarket, c.account?.market) })), ...orders.map((o) => ({ code: o.productCode, market: o.market }))];
  const pm = productMarkets(seen, new Map<string, string | null | undefined>([...econ.map((e) => [e.productCode, e.market] as [string, string]), ...Object.entries(confirmed)]));
  const codes = new Set<string>([...econ.map((e) => e.productCode), ...Object.keys(confirmed), ...seen.flatMap((s) => (s.code ? [s.code] : []))]);
  return new Map([...codes].map((code) => [code, pm.homeOf(code)]));
}
