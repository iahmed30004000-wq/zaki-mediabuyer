/**
 * THE MARKET OF A PRODUCT, FROM WHAT THE OMS SAYS (D225) — pure. The catalogue used to be written with a made-up market («SY»), so a Jordan product sat on Syria and
 * the campaigns of two same-named products could not be told apart. The OMS knows where a product is sold: its store (when it sends the id) and the currency of its
 * prices. Both are read through the site's own book («البلدان والمتاجر»), never through a code written here:
 *
 *   store     the product carries the id the OMS knows its store by, and a store of the book has it → that store's country
 *   currency  no store id (or one the book does not hold): the currency of the prices. It places the product only when exactly ONE country the owner has switched on
 *             uses that currency. Dollars place nothing (the OMS also sends dollars for a product with no store), and a currency two countries share places nothing.
 *
 * Nothing placed = no market: the row keeps what it has. A market the owner typed is never asked about here (the caller leaves such a row alone).
 */
import { BASE_CURRENCY, normalizeCurrency } from "./currency";

export interface MarketBook {
  countries: readonly { key: string; currency: string; active: boolean }[];
  stores: readonly { countryKey: string; omsStoreId: string | null }[];
}

export type MarketFrom = "store" | "currency";

export function marketFromOms(p: { storeId?: string | null; currency?: string | null }, book: MarketBook): { market: string; via: MarketFrom } | null {
  const known = new Set(book.countries.map((c) => c.key));
  const id = p.storeId?.trim();
  if (id) {
    const stores = book.stores.filter((s) => s.omsStoreId?.trim() === id && known.has(s.countryKey));
    const countries = [...new Set(stores.map((s) => s.countryKey))];
    if (countries.length === 1) return { market: countries[0]!, via: "store" };
  }
  const cur = p.currency ? normalizeCurrency(p.currency) : null;
  if (!cur || cur === BASE_CURRENCY) return null;
  const same = book.countries.filter((c) => c.active && normalizeCurrency(c.currency) === cur);
  return same.length === 1 ? { market: same[0]!.key, via: "currency" } : null;
}
