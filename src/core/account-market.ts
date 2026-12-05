/**
 * THE MARKET OF AN AD ACCOUNT (D198) — pure. An account the owner never gave a market is placed from what it actually does: the countries its ad sets target (`targeting.geo_locations.countries`, the field the
 * launch checks write and read), else the markets its campaign names say. The rule is a clear majority of single-market votes; a mixed or empty account stays without one (it is listed, never guessed).
 */
import { MARKETS, type Market } from "./naming";

const KNOWN = new Set<string>(MARKETS);

/** The market codes of one ad set's targeting (upper case, only the ones the site works with). */
export function countriesOfTargeting(targeting: unknown): Market[] {
  const list = (targeting as { geo_locations?: { countries?: unknown } } | null | undefined)?.geo_locations?.countries;
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((c) => String(c).toUpperCase()).filter((c) => KNOWN.has(c)))] as Market[];
}

export interface AccountMarket {
  market: Market | null;
  via: "geo" | "name" | null;
  /** the votes it was read from, by market */
  votes: Record<string, number>;
}

/** `geo`: the countries of each ad set; `names`: the market each campaign's name says (null when it says none). */
export function marketOfAccount(input: { geo: readonly (readonly string[])[]; names: readonly (string | null | undefined)[] }, majority = 0.6): AccountMarket {
  const pick = (votes: Record<string, number>): Market | null => {
    const total = Object.values(votes).reduce((n, v) => n + v, 0);
    const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    return best && total > 0 && best[1] / total >= majority ? (best[0] as Market) : null;
  };
  // an ad set that targets one country is one vote for it; one that targets several says nothing
  const geoVotes: Record<string, number> = {};
  for (const c of input.geo) if (c.length === 1 && KNOWN.has(c[0]!)) geoVotes[c[0]!] = (geoVotes[c[0]!] ?? 0) + 1;
  const g = pick(geoVotes);
  if (g) return { market: g, via: "geo", votes: geoVotes };
  const nameVotes: Record<string, number> = {};
  for (const n of input.names) if (n && KNOWN.has(n)) nameVotes[n] = (nameVotes[n] ?? 0) + 1;
  const n = pick(nameVotes);
  return n ? { market: n, via: "name", votes: nameVotes } : { market: null, via: null, votes: Object.keys(geoVotes).length ? geoVotes : nameVotes };
}

/** D218: every country an ad set targets, as Meta says it (two upper-case letters) — the linker keeps only the ones the site holds. */
export function targetedCountries(targeting: unknown): string[] {
  const list = (targeting as { geo_locations?: { countries?: unknown } } | null | undefined)?.geo_locations?.countries;
  return Array.isArray(list) ? [...new Set(list.map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))] : [];
}
