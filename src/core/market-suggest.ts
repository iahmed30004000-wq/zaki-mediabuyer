/**
 * A SUGGESTION for the market of a campaign or a product that has none (T11 · D188) — pure, and only a suggestion: nothing is written until the owner presses confirm on that row (or on «أكّد المقترحات»).
 * The name comes first: a token such as `_SY_` or `-JO-` (two capital letters between non-letters, and a country the site knows). A name that says two different countries is ambiguous: no suggestion (the account does not decide it).
 * A name that says none falls back to the market of the ad account. Nothing else is guessed: no match is null and the row stays manual (the owner picks a country).
 */
export interface MarketSuggestion {
  market: string;
  /** where it came from: the name, or the ad account */
  source: "name" | "account";
}

const CODE = /^[A-Z]{2}$/;

/** The country codes a name carries as a token: split on anything that is not a Latin letter or a digit (the underscore too), keep two-capital-letter tokens that are in `known`. */
export function marketTokens(name: string, known: readonly string[]): string[] {
  const ok = new Set(known.map((k) => k.toUpperCase()));
  const found = new Set<string>();
  for (const t of name.split(/[^A-Za-z0-9]+/)) if (CODE.test(t) && ok.has(t)) found.add(t);
  return [...found];
}

export function suggestMarket(input: { name: string; accountMarket?: string | null; known: readonly string[] }): MarketSuggestion | null {
  const tokens = marketTokens(input.name, input.known);
  if (tokens.length > 1) return null;
  if (tokens.length === 1) return { market: tokens[0]!, source: "name" };
  const account = (input.accountMarket ?? "").trim().toUpperCase();
  return CODE.test(account) ? { market: account, source: "account" } : null;
}

/**
 * A product's suggestion: its own name and code and the names of its campaigns are read together (two different countries anywhere is ambiguous), and the account market is used only when every account of its campaigns agrees on ONE.
 */
export function suggestProductMarket(input: { code: string; name: string; campaignNames: readonly string[]; accountMarkets: readonly (string | null | undefined)[]; known: readonly string[] }): MarketSuggestion | null {
  const accounts = [...new Set(input.accountMarkets.map((m) => (m ?? "").trim().toUpperCase()).filter((m) => CODE.test(m)))];
  return suggestMarket({ name: [input.name, input.code, ...input.campaignNames].join(" "), accountMarket: accounts.length === 1 ? accounts[0]! : null, known: input.known });
}
