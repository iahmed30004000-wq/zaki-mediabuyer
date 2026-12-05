/**
 * PLACING SPEND AND ORDERS IN A COUNTRY, the server half (D218; the rules are src/core/market-link.ts). `loadLinkBook` is what the places screen holds; `relinkCampaigns` re-places every campaign the NAME and the owner's confirmation
 * did not place — after a sync, and whenever the owner changes a link, a page, a store or a country — so a country added in «البلدان والمتاجر» gets its spend by itself. A campaign the site's naming or the owner placed is never moved.
 */
import { linksFrom, placeCampaign, type LinkBook } from "@/core/market-link";
import { parseCampaignName } from "@/core/naming";
import { db } from "./db";
import { forget } from "./memo";
import { loadPlaces, placesChanged } from "./places";
import { getSetting } from "./settings";

export async function loadLinkBook(): Promise<LinkBook> {
  const book = await loadPlaces();
  return { countries: book.countries.map((c) => c.key), pages: book.pages.map((p) => ({ code: p.code, storeKey: p.storeKey })), stores: book.stores.map((s) => ({ key: s.key, countryKey: s.countryKey, omsStoreId: s.omsStoreId })) };
}

export interface Relinked {
  /** campaigns whose market changed */
  moved: number;
  /** campaigns no signal placed */
  unplaced: number;
}

export async function relinkCampaigns(): Promise<Relinked> {
  placesChanged();
  const [book, links, rows] = await Promise.all([
    loadLinkBook(),
    getSetting("country.links").then(linksFrom),
    db.campaign.findMany({ select: { id: true, name: true, parsedMarket: true, marketVia: true, marketConfirmed: true, account: { select: { metaId: true, market: true } }, adsets: { select: { pageCode: true, countries: true } } } }),
  ]);
  let moved = 0;
  let unplaced = 0;
  for (const c of rows) {
    // what the name and the owner said first is never moved here
    if (c.marketVia === "name" || c.marketVia === "confirmed") continue;
    const placed = placeCampaign(
      { name: c.name, fromName: parseCampaignName(c.name)?.market ?? null, confirmed: c.marketConfirmed, accountMetaId: c.account?.metaId ?? null, accountMarket: c.account?.market ?? null, adsets: c.adsets.map((a) => ({ pageCode: a.pageCode, countries: a.countries ?? [] })) },
      links,
      book,
    );
    if (!placed.market) unplaced++;
    // `account_market` is the old reading (the market of the account): it stays read through `campaignMarket`, so a campaign it places is not written
    const market = placed.via === "account_market" ? null : placed.market;
    const via = placed.via === "account_market" ? null : placed.via;
    if ((c.parsedMarket ?? null) === market && (c.marketVia ?? null) === via) continue;
    await db.campaign.update({ where: { id: c.id }, data: { parsedMarket: market, marketVia: via } });
    moved++;
  }
  if (moved) forget("numbers:");
  return { moved, unplaced };
}
