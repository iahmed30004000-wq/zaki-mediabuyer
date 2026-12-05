/**
 * THE OMS ADAPTER (spec 9.2) — read only. Orders with the ad they came from, and the product numbers.
 * The contract: `/api/v1`, a token per system, amounts as decimal strings, no customer name / phone / address in
 * any answer (`capi_ref` is an encrypted reference only CAPI code opens). Anything that looks like a phone in a
 * field is refused, not stored.
 */
import { z } from "zod";
import { maturesAt } from "@/core/maturity";
import { parseAdName, parseCampaignName } from "@/core/naming";
import { cleanReasonCode } from "@/core/rejection";

export const OmsOrder = z.object({
  order_id: z.string(),
  product_code: z.string(),
  country: z.string(),
  channel: z.string(),
  ad_id: z.string().nullable().optional(),
  adset_id: z.string().nullable().optional(),
  campaign_id: z.string().nullable().optional(),
  ad_name: z.string().nullable().optional(),
  landing_page: z.string().nullable().optional(),
  status: z.enum(["new", "confirmed", "shipped", "delivered", "returned", "canceled"]),
  created_at: z.string(),
  confirmed_at: z.string().nullable().optional(),
  shipped_at: z.string().nullable().optional(),
  delivered_at: z.string().nullable().optional(),
  returned_at: z.string().nullable().optional(),
  canceled_at: z.string().nullable().optional(),
  order_value: z.string(),
  collected: z.string().nullable().optional(),
  currency: z.string(),
  is_fake: z.boolean().optional(),
  first_contact_at: z.string().nullable().optional(),
  capi_ref: z.string().nullable().optional(),
  // A8: the shipping company and the parcel (optional until the OMS sends them)
  courier: z.object({ code: z.string().nullable().optional(), name: z.string().nullable().optional(), has_api: z.boolean().nullable().optional() }).nullable().optional(),
  barcode: z.string().nullable().optional(),
  city: z.union([z.string(), z.number()]).nullable().optional(),
  region: z.union([z.string(), z.number()]).nullable().optional(),
  // D218: why it was refused (a code from the OMS's fixed list) and, after shipping, why it came back; the store it came from. Both spellings are read (the OMS's own field names are camelCase). The free-text note is NOT read: it can hold a customer's words.
  rejection_reason: z.string().nullable().optional(),
  rejectionReason: z.string().nullable().optional(),
  return_reason: z.string().nullable().optional(),
  returnReason: z.string().nullable().optional(),
  store_id: z.union([z.string(), z.number()]).nullable().optional(),
  storeId: z.union([z.string(), z.number()]).nullable().optional(),
});
export type OmsOrder = z.infer<typeof OmsOrder>;

const Page = z.object({ items: z.array(OmsOrder), next_cursor: z.string().nullable().optional() });

/**
 * A figure the OMS has no single source for comes back as null, never as a guess: delivery and return fees are per
 * courier × region there (a value only when every active fee agrees), there is no COD percentage, and a cost kept in
 * lira has no dollar rate. A null never wipes a number the owner typed in Settings (`economicsFromOms`).
 */
export const OmsProduct = z.object({
  code: z.string(),
  name: z.string(),
  /** the currency of the prices and the fees (the OMS always sends it; absent = dollars) */
  currency: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  unit_cost_usd: z.string().nullable().optional(),
  price_options: z.array(z.object({ price: z.string() })).optional(),
  stock_days: z.number().nullable().optional(),
  delivery_fee: z.string().nullable().optional(),
  return_fee: z.string().nullable().optional(),
  cod_fee_pct: z.string().nullable().optional(),
});
export type OmsProduct = z.infer<typeof OmsProduct>;

export interface OmsOptions {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
  /** the wait between retries of a «too many requests» answer (tests pass their own) */
  sleep?: (ms: number) => Promise<void>;
}

/** An answer that was not «ok»: the door, the status, and the OMS's own error code and missing scope — never its body. */
export class OmsError extends Error {
  constructor(
    public path: string,
    public status: number,
    public code: string | null,
    public scope: string | null,
  ) {
    super(`OMS ${path} answered ${status}${code ? ` (${code}${scope ? ` ${scope}` : ""})` : ""}`);
    this.name = "OmsError";
  }
}

/** The OMS says why in `{ error: { code, details: { required } } }`; only those two words are read, and only in their own shape. */
async function refusalOf(path: string, res: Response): Promise<OmsError> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: unknown; details?: { required?: unknown } } } | null;
  const code = typeof body?.error?.code === "string" && /^[A-Z_]{2,40}$/.test(body.error.code) ? body.error.code : null;
  const required = body?.error?.details?.required;
  const scope = code && typeof required === "string" && /^[a-z]+(\.[a-z]+)+$/.test(required) ? required : null;
  return new OmsError(path, res.status, code, scope);
}

/** The OMS allows 30 calls a minute: a long first pull waits as long as it says (at most a minute) and goes on. */
export const MAX_429_TRIES = 4;

async function get(o: OmsOptions, path: string) {
  const wait = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let attempt = 1; ; attempt++) {
    const res = await (o.fetch ?? fetch)(`${o.baseUrl.replace(/\/$/, "")}/api/v1${path}`, {
      headers: { authorization: `Bearer ${o.token}`, "x-request-id": crypto.randomUUID() },
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return res.json();
    if (res.status === 429 && attempt < MAX_429_TRIES) {
      const after = Number(res.headers.get("retry-after"));
      await wait(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : 20_000 * attempt, 60_000));
      continue;
    }
    throw await refusalOf(path.split("?")[0]!, res);
  }
}

/**
 * At most this many pages in one sync (200 orders each on the OMS side = 20 000 orders). A sync that would need more
 * stops and fails loudly rather than walking the OMS for ever; so does a cursor the OMS hands back twice.
 */
export const MAX_PAGES = 100;

/** Every order updated since `since`, following the cursor. */
export async function readOrders(o: OmsOptions, since: Date): Promise<OmsOrder[]> {
  const out: OmsOrder[] = [];
  const seen = new Set<string>();
  let cursor: string | null | undefined;
  let pages = 0;
  do {
    if (++pages > MAX_PAGES) throw new Error(`OMS /orders/attribution: more than ${MAX_PAGES} pages in one sync — stopped`);
    const q = new URLSearchParams({ updated_since: since.toISOString() });
    if (cursor) q.set("cursor", cursor);
    const page = Page.parse(await get(o, `/orders/attribution?${q}`));
    out.push(...page.items);
    cursor = page.next_cursor;
    if (cursor && seen.has(cursor)) throw new Error("OMS /orders/attribution: the same cursor came back twice — stopped");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return out;
}

/** One call at the orders door (the last hour, one order): does the key open it, and does the answer have the agreed shape. */
export async function checkOrdersDoor(o: OmsOptions, now = new Date()): Promise<void> {
  const q = new URLSearchParams({ updated_since: new Date(now.getTime() - 3_600_000).toISOString(), limit: "1" });
  Page.parse(await get(o, `/orders/attribution?${q}`));
}

/** What the catalogue is asked for — every name must be in contracts/oms-mediabuyer.v1/products-page.schema.json. */
export const PRODUCT_FIELDS = ["code", "name", "aliases", "unit_cost_usd", "price_options", "stock_days", "delivery_fee", "return_fee", "cod_fee_pct"] as const;

/** What the key opens with «products.read» alone: the catalogue and its prices, without costs, fees or stock. */
export const BASIC_PRODUCT_FIELDS = ["code", "name", "aliases", "price_options"] as const;

async function askProducts(o: OmsOptions, fields: readonly string[]): Promise<OmsProduct[]> {
  // the OMS answers 100 products unless asked; 500 is its own ceiling
  const data = await get(o, `/products?fields=${fields.join(",")}&limit=500`);
  return z.array(OmsProduct).parse(Array.isArray(data) ? data : (data as { items: unknown }).items);
}

/**
 * The catalogue. A key without the cost scope is refused the whole answer (403) the moment one cost field is named, so the products are then read without
 * them — they must reach the site — and the refusal is handed back to be said (audit fix A1). A key that may not read products at all still fails.
 */
export async function readCatalogue(o: OmsOptions): Promise<{ products: OmsProduct[]; costsRefused: string | null }> {
  try {
    return { products: await askProducts(o, PRODUCT_FIELDS), costsRefused: null };
  } catch (e) {
    if (!(e instanceof OmsError && e.status === 403)) throw e;
    return { products: await askProducts(o, BASIC_PRODUCT_FIELDS), costsRefused: e.message };
  }
}

export const readProducts = async (o: OmsOptions): Promise<OmsProduct[]> => (await readCatalogue(o)).products;

const PHONE = /(?:\+|00)\d{8,}|\b0?[79]\d{8}\b/;

/**
 * A landing address carries the ad's own numbers (`utm_content=<ad id>` and its campaign / ad-set): a Meta id is 15–18 digits that never start with 0, and a run of zeros inside it ("…10000000009")
 * looks like an international phone prefix to the check above. Only the VALUE of those named parameters, and only when it is a plain number that does not start with 0 (a phone starts with 00 or +),
 * is taken out before the phone check; every other part of the address is still checked as it was. (T8)
 */
const ID_PARAM = /([?&](?:utm_content|utm_term|utm_campaign|ad_id|adset_id|campaign_id)=)[1-9]\d{5,24}(?=$|[&#])/gi;
const phoneLike = (landing: string): boolean => PHONE.test(landing.replace(ID_PARAM, "$1"));

/**
 * How an order is tied to an ad, best first (spec 5.7): the ad id from the link / first message, else the ad name
 * (CR code), else the campaign's naming (product level only), else none — and the method is stored, so every
 * number derived from it says «حقيقي» or «تقدير».
 */
export function attributionOf(o: OmsOrder): { method: "ad_id" | "naming" | "none"; creativeCode: string | null } {
  if (o.ad_id) return { method: "ad_id", creativeCode: o.ad_name ? parseAdName(o.ad_name)?.creativeCode ?? null : null };
  const byAd = o.ad_name ? parseAdName(o.ad_name) : null;
  if (byAd) return { method: "naming", creativeCode: byAd.creativeCode };
  if (o.campaign_id && parseCampaignName(o.campaign_id)) return { method: "naming", creativeCode: null };
  return { method: "none", creativeCode: null };
}

/**
 * What the pull stores: the order itself, with a phone-like free field (the ad's name, the landing address) left OUT and counted — never kept. The strict `toAttributedOrder` refuses such an order whole, which used to fail
 * the entire pull for one order and kept every later order out until it aged past the window (T4 · D141): the numbers stood still for a field that is not the order.
 */
export function safeAttributedOrder(o: OmsOrder, confirmWindowH: number): { row: ReturnType<typeof toAttributedOrder>; scrubbed: ("ad_name" | "landing_page")[] } {
  const scrubbed: ("ad_name" | "landing_page")[] = [];
  const clean: OmsOrder = { ...o };
  if (o.ad_name && PHONE.test(o.ad_name)) {
    clean.ad_name = null;
    scrubbed.push("ad_name");
  }
  if (o.landing_page && phoneLike(o.landing_page)) {
    clean.landing_page = null;
    scrubbed.push("landing_page");
  }
  return { row: toAttributedOrder(clean, confirmWindowH), scrubbed };
}

/**
 * The site counts web orders by the word «website» (reports, alerts, why-lost, CAPI), but the OMS's own word for an order that came from a landing page is its own business: the contract example says
 * `landing_page`. Every spelling of «a web page» is stored as «website»; messaging channels are only lower-cased; nothing else is guessed. (T8 · D164)
 */
const WEB_CHANNELS = new Set(["website", "web", "site", "landing", "landing_page", "landing_pages", "pages", "zaki_pages", "online"]);
export const channelOf = (raw: string): string => {
  const c = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return WEB_CHANNELS.has(c) ? "website" : c;
};

/** The row stored for an order — refuses anything that smells of a phone number in a free field. */
export function toAttributedOrder(o: OmsOrder, confirmWindowH: number) {
  for (const [v, test] of [[o.ad_name, PHONE.test.bind(PHONE)], [o.landing_page, phoneLike]] as const) if (v && test(v)) throw new Error(`order ${o.order_id}: a phone-like value in a public field — refused`);
  const created = new Date(o.created_at);
  const d = (v: string | null | undefined) => (v ? new Date(v) : null);
  return {
    omsOrderId: o.order_id,
    productCode: o.product_code,
    market: o.country,
    channel: channelOf(o.channel),
    adId: o.ad_id ?? null,
    adSetId: o.adset_id ?? null,
    campaignId: o.campaign_id ?? null,
    adName: o.ad_name ?? null,
    lpUrl: o.landing_page ?? null,
    method: attributionOf(o).method,
    status: o.status,
    createdAtOms: created,
    confirmedAt: d(o.confirmed_at),
    shippedAt: d(o.shipped_at),
    deliveredAt: d(o.delivered_at),
    returnedAt: d(o.returned_at),
    canceledAt: d(o.canceled_at),
    orderValue: o.order_value,
    collected: o.collected ?? null,
    currency: o.currency,
    isFake: o.is_fake ?? false,
    capiRef: o.capi_ref ?? null,
    matureAt: maturesAt(created, confirmWindowH),
    ...courierFields(o),
    ...reasonFields(o),
  };
}

/** D218: the refusal codes and the store of an order — a code only when it is shaped like one (a sentence or a number is dropped, never kept), the store id only in its own shape. */
export function reasonFields(o: Pick<OmsOrder, "rejection_reason" | "rejectionReason" | "return_reason" | "returnReason" | "store_id" | "storeId">) {
  const store = String(o.store_id ?? o.storeId ?? "").trim();
  return {
    rejectionReason: cleanReasonCode(o.rejection_reason ?? o.rejectionReason),
    returnReason: cleanReasonCode(o.return_reason ?? o.returnReason),
    storeId: /^[A-Za-z0-9_-]{1,60}$/.test(store) ? store : null,
  };
}

/** A courier, a parcel number and a place — each kept only in its own shape (a phone-like or long free text is dropped, never stored). */
export function courierFields(o: Pick<OmsOrder, "courier" | "barcode" | "city" | "region">) {
  const word = (v: string | number | null | undefined, max: number) => {
    const t = v == null ? "" : String(v).trim();
    return t && t.length <= max && !PHONE.test(t) && !/\d{7,}|@/.test(t) ? t : null;
  };
  const code = o.courier?.code?.trim();
  const courierCode = code && /^[A-Za-z0-9_-]{1,40}$/.test(code) ? code : null;
  const barcode = o.barcode?.trim();
  return {
    courierCode,
    courierName: courierCode ? word(o.courier?.name, 80) : null,
    courierHasApi: courierCode ? o.courier?.has_api ?? false : null,
    barcode: barcode && /^[A-Za-z0-9-]{4,40}$/.test(barcode) ? barcode : null,
    city: word(o.city, 60),
    region: word(o.region, 60),
  };
}

/**
 * The customer identifiers behind `capi_ref`, for CAPI only (spec 9.2: «بينفك بكود CAPI بس»). Asked by POST so no
 * reference ever sits in a URL or a log; the answer is used in memory, hashed, and dropped — never stored.
 */
export const CapiIdentifiers = z.object({
  ref: z.string(),
  phone_e164: z.string().nullable().optional(),
  fbc: z.string().nullable().optional(),
  fbp: z.string().nullable().optional(),
  external_ref: z.string().nullable().optional(),
  ctwa_clid: z.string().nullable().optional(),
  waba_id: z.string().nullable().optional(),
  page_id: z.string().nullable().optional(),
  psid: z.string().nullable().optional(),
});
export type CapiIdentifiers = z.infer<typeof CapiIdentifiers>;

export async function readCapiIdentifiers(o: OmsOptions, refs: string[]): Promise<Map<string, CapiIdentifiers>> {
  const out = new Map<string, CapiIdentifiers>();
  if (!refs.length) return out;
  const res = await (o.fetch ?? fetch)(`${o.baseUrl.replace(/\/$/, "")}/api/v1/capi/identifiers`, {
    method: "POST",
    headers: { authorization: `Bearer ${o.token}`, "content-type": "application/json", "x-request-id": crypto.randomUUID() },
    body: JSON.stringify({ refs }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`OMS /capi/identifiers answered ${res.status}`);
  const data = (await res.json()) as { items?: unknown };
  for (const item of z.array(CapiIdentifiers).parse(data.items ?? [])) out.set(item.ref, item);
  return out;
}
