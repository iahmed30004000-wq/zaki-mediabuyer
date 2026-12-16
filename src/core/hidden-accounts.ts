/** The ad accounts the owner hides from the ads page (D354): a list of Meta ids in a setting. Pure. Hiding only takes an account off the page and its filters — nothing in Meta changes, and the account is still read, judged and kept safe. */
export const ACCOUNT_ID = /^act_\d{5,25}$/;

/** the stored value → the ids hidden (anything that is not a list of account ids is «none hidden»; each id once) */
export function parseHidden(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === "string" && ACCOUNT_ID.test(x)))].slice(0, 50) : [];
}

/** the list after hiding or showing one account */
export function withHidden(list: readonly string[], metaId: string, hidden: boolean): string[] {
  const rest = parseHidden(list).filter((x) => x !== metaId);
  return hidden && ACCOUNT_ID.test(metaId) ? [...rest, metaId] : rest;
}

/** an account is on the page unless the owner hid it */
export const visibleAccount = (hidden: readonly string[], metaId: string | null | undefined): boolean => !metaId || !hidden.includes(metaId);
