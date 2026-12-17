/**
 * THE PRODUCT THE OWNER SAID (D368) — pure. A campaign whose name says no product (and no alias finds one) is «بلا منتج». The owner can say which product it is («حدّد المنتج»): the choice is kept in the setting `campaign.products` (Meta campaign id → product
 * code), because the structure sync writes a campaign's product from its name on every run and would wipe a column written by hand. A name that says a product still wins over the owner's word.
 */
export const OWNER_PRODUCT_CODE = /^[A-Za-z0-9_]{1,40}$/;
export const OWNER_CAMPAIGN_ID = /^\d{5,25}$/;

/** the stored value → the choices that hold (a campaign id that is digits, a product code that is a code); anything else is dropped */
export function parseOwnerProducts(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 2000)) if (OWNER_CAMPAIGN_ID.test(k) && typeof v === "string" && OWNER_PRODUCT_CODE.test(v)) out[k] = v;
  return out;
}

/** the choices after one more (`null` takes the campaign's back out: it goes back to what the name and the aliases say) */
export function withOwnerProduct(list: Readonly<Record<string, string>>, campaignId: string, code: string | null): Record<string, string> {
  const rest = Object.fromEntries(Object.entries(parseOwnerProducts(list)).filter(([k]) => k !== campaignId));
  return code !== null && OWNER_CAMPAIGN_ID.test(campaignId) && OWNER_PRODUCT_CODE.test(code) ? { ...rest, [campaignId]: code } : rest;
}
