/**
 * D370 · the site remembers each person's LAST filter on the three tabs of the ads (campaigns · bank · tests), so opening the tab again shows what they left (the owner 17/12). Pure: which parts of the address count as a filter, how it is kept as one short text,
 * and when the page should put it back (only when the tab is opened bare — an address that names any filter, or «مسح الفلاتر» (`cl`), is never overridden).
 */
export const LAST_PAGES = ["campaigns", "bank", "tests"] as const;
export type LastPage = (typeof LAST_PAGES)[number];

/** the parts of the address that are the person's filters, per tab (a navigation part such as `view`, `open` or `unplaced` is never one of them) */
export const FILTER_KEYS: Record<LastPage, readonly string[]> = {
  campaigns: ["acct", "product", "st", "vd", "camp", "srt", "d", "from", "to", "sh", "vw"],
  bank: ["product", "vd", "bd", "section", "sort", "cost", "grp", "pg", "sfrom", "sto", "ufrom", "uto", "hk", "preset", "q", "d", "from", "to"],
  tests: ["account", "es", "d", "from", "to"],
};
/** parts that do not decide whether the tab was «opened bare» (the country is the header's) */
const NEUTRAL = new Set(["country", "market", "limit"]);
const MAX = 400;
const VALUE = /^[^\p{C}<>&=#]{1,80}$/u;

export const isLastPage = (v: unknown): v is LastPage => typeof v === "string" && (LAST_PAGES as readonly string[]).includes(v);

/** the filters of an address as one text (`a=1&b=2`), only the tab's own parts, only plain short values; nothing else is ever kept */
export function lastQueryOf(page: LastPage, search: Record<string, unknown> | URLSearchParams): string {
  const get = (k: string): string | null => {
    const v = search instanceof URLSearchParams ? search.get(k) : (search as Record<string, unknown>)[k];
    return typeof v === "string" && VALUE.test(v) ? v : null;
  };
  const q = new URLSearchParams();
  for (const k of FILTER_KEYS[page]) {
    const v = get(k);
    if (v !== null) q.set(k, v);
  }
  const out = q.toString();
  return out.length <= MAX ? out : "";
}

/** the saved text read safely: a part that is not one of the tab's own is dropped */
export function sanitizeLast(raw: unknown): Partial<Record<LastPage, string>> {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Partial<Record<LastPage, string>> = {};
  for (const page of LAST_PAGES) {
    const v = r[page];
    if (typeof v !== "string" || v.length > MAX) continue;
    const clean = lastQueryOf(page, new URLSearchParams(v));
    if (clean) out[page] = clean;
  }
  return out;
}

/** true when the address names no filter at all and did not ask to clear them: the page may put the last ones back */
export function shouldRestore(page: LastPage, search: Record<string, unknown>): boolean {
  void page;
  if (search.cl !== undefined) return false;
  // only neutral parts (the country, a limit) may be there: any other part is either a filter or a different screen (`view`, `open`…)
  return Object.keys(search).every((k) => NEUTRAL.has(k));
}
