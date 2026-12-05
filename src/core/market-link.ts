/**
 * WHICH COUNTRY A CAMPAIGN'S SPEND AND AN ORDER BELONG TO (D218) — pure. A country or a store the owner adds in «البلدان والمتاجر» must get its spend and its orders on its own, without a line of code and without a campaign
 * name that follows the site's naming. A campaign is placed by the FIRST of these that says a country (the order is the order of trust: what the name or the owner said first, what is only a hint last):
 *
 *   name       the campaign name follows the site's naming (`SY_TRF01_…`)
 *   confirmed  the owner confirmed a market for it
 *   prefix     the name starts with a prefix the owner linked to a country («AlMubarak» → JO)
 *   account    the owner linked its ad account to a country
 *   token      the name carries ONE code of a country the site holds, between separators (`AlMubarak_X_JO_Y` → JO)
 *   page       its ad sets belong to a page linked to a store of a country
 *   geo        all its ad sets target the same single country
 *   account_market  the market written on its ad account
 *
 * A campaign none of them places stays unplaced: its spend is shown on the line «غير مربوط» with its amount, never dropped and never given to a country by a guess. An order is placed by the country the OMS says; when that
 * is not a country the site holds, by the store it came from (the id the OMS knows the store by).
 */

export type MarketVia = "name" | "confirmed" | "prefix" | "account" | "token" | "page" | "geo" | "account_market";

/** the owner's links, kept in the setting `country.links` */
export interface MarketLinks {
  /** an ad account (`act_…`) → a country code */
  accounts: Record<string, string>;
  /** a campaign-name prefix → a country code */
  prefixes: Record<string, string>;
}

export const EMPTY_LINKS: MarketLinks = { accounts: {}, prefixes: {} };

const CODE = /^[A-Z]{2}$/;

/** The links as saved, cleaned: a wrong code or an empty key is dropped. */
export function linksFrom(saved: unknown): MarketLinks {
  const pick = (v: unknown, key: (k: string) => string | null): Record<string, string> => {
    const out: Record<string, string> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [k, c] of Object.entries(v as Record<string, unknown>)) {
        const kk = key(k);
        if (kk && typeof c === "string" && CODE.test(c)) out[kk] = c;
      }
    }
    return out;
  };
  const s = (saved ?? {}) as { accounts?: unknown; prefixes?: unknown };
  return {
    accounts: pick(s.accounts, (k) => (/^act_[A-Za-z0-9_]{1,60}$/.test(k.trim()) ? k.trim() : null)),
    prefixes: pick(s.prefixes, (k) => (k.trim().length >= 2 && k.trim().length <= 40 ? k.trim() : null)),
  };
}

/** What the places screen holds that the placing needs. `countries` are ALL the countries of the book (the ones that are switched off too: a campaign of a country switched off still belongs to it). */
export interface LinkBook {
  countries: readonly string[];
  /** a page code (SP · VP …) → the store it is linked to */
  pages: readonly { code: string | null; storeKey: string | null }[];
  stores: readonly { key: string; countryKey: string; omsStoreId: string | null }[];
}

export interface CampaignFacts {
  name: string;
  /** the market the site's naming reads from the name, null when the name does not follow it */
  fromName: string | null;
  confirmed: string | null;
  accountMetaId: string | null;
  accountMarket: string | null;
  adsets: readonly { pageCode: string | null; countries: readonly string[] }[];
}

export interface Placed {
  market: string | null;
  via: MarketVia | null;
}

/** The codes a name carries as whole words (`AlMubarak_SALES_JO_C01` → JO), only the ones the book holds. */
export function codesInName(name: string, known: ReadonlySet<string>): string[] {
  return [...new Set(name.split(/[^A-Za-z0-9]+/).filter((t) => CODE.test(t) && known.has(t)))];
}

export function placeCampaign(c: CampaignFacts, links: MarketLinks, book: LinkBook): Placed {
  const known = new Set(book.countries);
  if (c.fromName) return { market: c.fromName, via: "name" };
  if (c.confirmed) return { market: c.confirmed, via: "confirmed" };
  const lower = c.name.trim().toLowerCase();
  const prefix = Object.keys(links.prefixes)
    .filter((p) => lower.startsWith(p.trim().toLowerCase()))
    .sort((a, b) => b.length - a.length)[0];
  if (prefix) return { market: links.prefixes[prefix]!, via: "prefix" };
  const byAccount = c.accountMetaId ? links.accounts[c.accountMetaId] : undefined;
  if (byAccount) return { market: byAccount, via: "account" };
  const tokens = codesInName(c.name, known);
  if (tokens.length === 1) return { market: tokens[0]!, via: "token" };
  const storeCountry = (storeKey: string | null) => (storeKey ? book.stores.find((s) => s.key === storeKey)?.countryKey ?? null : null);
  const pageCountries = new Set(c.adsets.flatMap((a) => (a.pageCode ? [storeCountry(book.pages.find((p) => p.code === a.pageCode)?.storeKey ?? null)] : [])).filter((x): x is string => !!x));
  if (pageCountries.size === 1) return { market: [...pageCountries][0]!, via: "page" };
  const targeted = c.adsets.filter((a) => a.countries.length > 0);
  const geo = new Set(targeted.map((a) => (a.countries.length === 1 ? a.countries[0]! : "*")));
  if (targeted.length && geo.size === 1 && !geo.has("*") && known.has([...geo][0]!)) return { market: [...geo][0]!, via: "geo" };
  if (c.accountMarket) return { market: c.accountMarket, via: "account_market" };
  return { market: null, via: null };
}

/** The country of an order: the one the OMS says when the site holds it, else the one of the store it came from, else what the OMS said (it is then «غير مربوط»). */
export function placeOrder(o: { country: string | null | undefined; storeId?: string | null }, book: LinkBook): string {
  const known = new Set(book.countries);
  const say = (o.country ?? "").trim().toUpperCase();
  if (known.has(say)) return say;
  const store = o.storeId ? book.stores.find((s) => s.omsStoreId && s.omsStoreId === o.storeId) : undefined;
  return store?.countryKey ?? say;
}

/** A market the site does not hold (none written, or a code that is not in the book) is not linked. */
export const isLinked = (market: string | null | undefined, countries: ReadonlySet<string>): boolean => !!market && countries.has(market);

/** «غير مربوط: X$ / N طلب» — null when nothing is unlinked. */
export function unlinkedLine(u: { spend: number; orders: number } | null | undefined): string | null {
  if (!u || (u.spend <= 0 && u.orders <= 0)) return null;
  const parts = [u.spend > 0 ? `${Math.round(u.spend * 100) / 100}$` : null, u.orders > 0 ? `${u.orders} طلب` : null].filter(Boolean);
  return `غير مربوط: ${parts.join(" / ")}`;
}

/**
 * D219: the country of one row of Meta's spend. A row with a campaign is the campaign's; the part of an account's day that no ad explains (`residual:<account>`) has no campaign but has an account, so it is the account's
 * (the owner's link, else the market written on it); an ad the structure never saw names nothing — null, «غير مربوط», never a guess.
 */
export function spendRowMarket(campaign: { market: string | null } | undefined, objectId: string, accountMarkets: ReadonlyMap<string, string | null>): string | null {
  if (campaign) return campaign.market;
  return objectId.startsWith("residual:") ? accountMarkets.get(objectId.slice("residual:".length)) ?? null : null;
}
