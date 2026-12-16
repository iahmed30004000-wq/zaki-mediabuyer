/**
 * CAMPAIGNS THAT ARE NOT THE OWNER'S (D359) — pure. A business account the owner's token can see sometimes carries somebody else's campaigns («Cozywear W27 Egypt»): their spend is not the owner's, so it must not sit in his numbers under «صرف بلا منتج».
 * The owner takes a campaign off with one button (a list of Meta ids in the setting `ads.hidden_campaigns`); an ad account he hid (`ads.hidden_accounts`) leaves the numbers the same way. Nothing in Meta changes and the data is still read and kept.
 */
export const CAMPAIGN_ID = /^[0-9]{5,25}$/;

/** the stored value → the campaign ids hidden (each once; anything else is «none») */
export function parseHiddenCampaigns(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === "string" && CAMPAIGN_ID.test(x)))].slice(0, 500) : [];
}

export function withHiddenCampaign(list: readonly string[], id: string, hidden: boolean): string[] {
  const rest = parseHiddenCampaigns(list).filter((x) => x !== id);
  return hidden && CAMPAIGN_ID.test(id) ? [...rest, id] : rest;
}

/**
 * A spend row (a campaign's, an ad's, or an account's own) is the owner's unless its campaign or its account was taken off. `accountOfCampaign` knows the account of every campaign the site has; a row of an object the structure never saw has
 * no account to judge by and stays (it is said by name on the screen, never dropped silently).
 */
export function isOursSpend(row: { objectId: string }, notOurs: { campaigns: ReadonlySet<string>; accounts: ReadonlySet<string> }, accountOfCampaign: ReadonlyMap<string, string>): boolean {
  if (notOurs.campaigns.has(row.objectId)) return false;
  const acct = accountOfCampaign.get(row.objectId) ?? (row.objectId.startsWith("residual:") ? row.objectId.slice("residual:".length) : row.objectId.startsWith("act_") ? row.objectId : null);
  return !acct || !notOurs.accounts.has(acct);
}
