/**
 * ORDERS PER LANDING PAGE (T8 · D161) — pure. From the orders the OMS hands back (no name, phone or address ever in them) to one line per product and page: how many orders, how many confirmed, and — when the site knows
 * what the ads that sent people to that page cost — the real cost of an order. The counts come from the OMS; the money comes from the site's own Meta numbers, converted to dollars with the owner's rates.
 * A page is the address WITHOUT its parameters (a parameter can carry anything): `host/path`, in lower case. An order with no page address is counted under «بلا صفحة» — never dropped, never guessed.
 */
export const NO_PAGE = "بلا صفحة";
const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;
const CONFIRMED = new Set(["confirmed", "shipped", "delivered", "returned"]);

export interface PageOrder {
  product_code: string;
  status: string;
  created_at: string;
  landing_page?: string | null;
  is_fake?: boolean;
}
export interface LandingPage {
  productCode: string;
  lpCode: string;
  url: string;
}

/** `https://Pages.example/p/abc?utm_x=1#top` → `pages.example/p/abc`; null for nothing, or an address that holds a phone-like run. */
export function pageKeyOf(landing: string | null | undefined): string | null {
  const raw = (landing ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const key = `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, "")}`;
    return PHONE.test(key) ? null : key.slice(0, 100);
  } catch {
    return null;
  }
}

export interface PageRow {
  product: string;
  page: string;
  /** the page's code in the owner's list («LP1»), when its address is in the list */
  lp: string | null;
  orders: number;
  confirmed: number;
  cancelled: number;
  /** the real cost of an order in dollars (the ads' spend with the card's fee ÷ the orders); null when it is not known */
  costPerOrder: number | null;
}

/** The orders of [from, to) (ISO instants) grouped by product and page. Fake orders never count. */
export function groupPages(orders: readonly PageOrder[], pages: readonly LandingPage[], from: Date, to: Date): PageRow[] {
  const listed = pages.map((p) => ({ ...p, key: pageKeyOf(p.url) })).filter((p) => p.key);
  const rows = new Map<string, PageRow>();
  for (const o of orders) {
    if (o.is_fake) continue;
    const at = Date.parse(o.created_at);
    if (!Number.isFinite(at) || at < from.getTime() || at >= to.getTime()) continue;
    const key = pageKeyOf(o.landing_page);
    const hit = key ? listed.find((p) => p.productCode === o.product_code && key.startsWith(p.key!)) ?? listed.find((p) => key.startsWith(p.key!)) : null;
    const page = hit?.key ?? key ?? NO_PAGE;
    const id = `${o.product_code}|${page}`;
    const r = rows.get(id) ?? { product: o.product_code, page, lp: hit?.lpCode ?? null, orders: 0, confirmed: 0, cancelled: 0, costPerOrder: null };
    r.orders++;
    if (CONFIRMED.has(o.status)) r.confirmed++;
    if (o.status === "canceled") r.cancelled++;
    rows.set(id, r);
  }
  return [...rows.values()].sort((a, b) => b.orders - a.orders || a.page.localeCompare(b.page));
}

/** Adds the real cost of an order: `spend` is dollars per `product|lp` (null = not known: a currency with no rate, or no spend recorded), `fx` the card's fee as a fraction. A page with no code, or no orders, has no cost. */
export function withCost(rows: readonly PageRow[], spend: ReadonlyMap<string, number | null>, fx: number): PageRow[] {
  return rows.map((r) => {
    const s = r.lp ? spend.get(`${r.product}|${r.lp}`) : undefined;
    return { ...r, costPerOrder: typeof s === "number" && r.orders > 0 ? Math.round((s * (1 + fx) / r.orders) * 100) / 100 : null };
  });
}
