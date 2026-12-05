/**
 * THE COMMAND DOOR (v1) — pure. `GET /api/v1/command/snapshot` hands «Zaki Command» (مركز القيادة) one read-only picture of what this site already stores:
 * the ads' days, the logged rounds, the video bank and the number of waiting decisions. Everything here is a fold over rows the route has already read;
 * nothing is computed that the site does not already hold, and a value that does not exist is `null` — never 0, never a guess.
 *
 *   - spend is dollars (the base currency of the site): `{ amount: "12.50", currency: "USD" }`, or null when it was not pushed or its currency has no rate
 *     (a group that holds even one such row is null as a whole — never a quiet partial sum, as src/core/currency.ts says);
 *   - dates are ISO-8601 (`YYYY-MM-DD` for a day, a full instant for `at` and `generated_at`);
 *   - NO ad token and NO customer data: the builders only copy the fields named below, free text goes through `scrubText`, and `assertSafe` is the net under
 *     the whole answer — the route refuses to send a body that carries a forbidden key or looks like a secret or a phone (tests/command-snapshot.test.ts holds it).
 */
import { privacyHits } from "@/gateway/privacy";

export const COMMAND_SCOPE = "command.read" as const;
export const SYSTEM = "mediabuyer" as const;
export const VERSION = "v1" as const;
/** Command asks for at most this many days per call. */
export const MAX_RANGE_DAYS = 92;

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

/** `from` and `to` are required `YYYY-MM-DD` (both ends included). A sentence on failure, the two days on success. */
export function parseRange(from: string | null, to: string | null): { from: string; to: string; start: Date; end: Date } | string {
  if (!from || !to || !DAY_RE.test(from) || !DAY_RE.test(to)) return "from و to لازم يكونوا YYYY-MM-DD";
  const start = new Date(`${from}T00:00:00Z`);
  const last = new Date(`${to}T00:00:00Z`);
  // `new Date("2026-02-31")` rolls over: only a day that round-trips is a real one
  if (Number.isNaN(start.getTime()) || Number.isNaN(last.getTime()) || dayKey(start) !== from || dayKey(last) !== to) return "تاريخ مش حقيقي";
  if (last < start) return "to قبل from";
  if ((last.getTime() - start.getTime()) / DAY_MS + 1 > MAX_RANGE_DAYS) return `أقصى نطاق ${MAX_RANGE_DAYS} يوم بالطلب`;
  return { from, to, start, end: new Date(last.getTime() + DAY_MS) };
}

// ───────────────────────────── ads_daily ─────────────────────────────

export interface Money {
  amount: string;
  currency: string;
}

export interface AdsDailyRow {
  date: string;
  country: string | null;
  product: string | null;
  channel: string | null;
  page: string | null;
  spend: Money | null;
  pixel_purchases: number | null;
  oms_orders: number | null;
  delivered: number | null;
}

/** One ad's day from the archive: where the ad sits, its dollars (null = no rate / unknown) and Meta's purchases. */
export interface InsightFact {
  date: string;
  country: string | null;
  product: string | null;
  /** the campaign's objective: WEB · MSG · RET */
  objective: string | null;
  page: string | null;
  /** dollars as a decimal string; null when the row's currency has no rate */
  usd: string | null;
  purchases: number;
}

/** One OMS order (no customer field at all): its day, where it came from and where it stands. */
export interface OrderFact {
  date: string;
  country: string | null;
  product: string | null;
  /** website · whatsapp · messenger */
  channel: string | null;
  page: string | null;
  delivered: boolean;
}

/** A product's day as it was pushed (no country of its own: the product's home market). */
export interface ProductDayFact {
  date: string;
  country: string | null;
  product: string;
  /** dollars (a push's money is dollars), null when not pushed */
  usd: string | null;
  pixelPurchases: number | null;
  ordersIn: number | null;
  delivered: number | null;
}

/** The two words Command sees: a landing page («website») or a conversation («messaging»). A campaign of any other objective has no channel we can name. */
export function channelOfObjective(objective: string | null | undefined): string | null {
  return objective === "WEB" ? "website" : objective === "MSG" ? "messaging" : null;
}
export function channelOfOrder(channel: string | null | undefined): string | null {
  return channel === "website" ? "website" : channel === "whatsapp" || channel === "messenger" ? "messaging" : null;
}

const sumDecimal = (parts: string[]): string => {
  // exact: dollars to cents-and-below as integers of 1e-6, so 0.1 + 0.2 stays 0.3
  const micro = parts.reduce((a, p) => a + Math.round(Number(p) * 1e6), 0);
  return (micro / 1e6).toFixed(2);
};

const keyOf = (r: { date: string; country: string | null; product: string | null; channel: string | null; page: string | null }) => JSON.stringify([r.date, r.country, r.product, r.channel, r.page]);

interface Cell {
  date: string;
  country: string | null;
  product: string | null;
  channel: string | null;
  page: string | null;
  spend: { parts: string[]; holed: boolean; seen: boolean };
  pixel: number | null;
  orders: number | null;
  delivered: number | null;
}

const cellOf = (r: { date: string; country: string | null; product: string | null; channel: string | null; page: string | null }): Cell => ({
  date: r.date, country: r.country, product: r.product, channel: r.channel, page: r.page,
  spend: { parts: [], holed: false, seen: false }, pixel: null, orders: null, delivered: null,
});

/**
 * Folds the three sources into the rows Command gets. The grain is (day, country, product, channel, page):
 *   - ad-level archive rows give spend and Meta's purchases;
 *   - the OMS orders of the same cell give `oms_orders` and `delivered`;
 *   - a product-day somebody pushed fills a (day, product) that has NO ad-level row at all (so nothing is counted twice) — its country is the product's home market, its channel and page are null.
 * A number a source does not have stays null.
 */
export function buildAdsDaily(insights: InsightFact[], orders: OrderFact[], productDays: ProductDayFact[]): AdsDailyRow[] {
  const cells = new Map<string, Cell>();
  const cell = (r: { date: string; country: string | null; product: string | null; channel: string | null; page: string | null }) => {
    const k = keyOf(r);
    let c = cells.get(k);
    if (!c) cells.set(k, (c = cellOf(r)));
    return c;
  };
  for (const i of insights) {
    const c = cell({ date: i.date, country: i.country, product: i.product, channel: channelOfObjective(i.objective), page: i.page });
    c.spend.seen = true;
    if (i.usd === null) c.spend.holed = true;
    else c.spend.parts.push(i.usd);
    c.pixel = (c.pixel ?? 0) + i.purchases;
  }
  for (const o of orders) {
    const c = cell({ date: o.date, country: o.country, product: o.product, channel: channelOfOrder(o.channel), page: o.page });
    c.orders = (c.orders ?? 0) + 1;
    c.delivered = (c.delivered ?? 0) + (o.delivered ? 1 : 0);
  }
  const covered = new Set([...cells.values()].map((c) => `${c.date}|${c.product}`));
  for (const p of productDays) {
    if (covered.has(`${p.date}|${p.product}`)) continue;
    const c = cell({ date: p.date, country: p.country, product: p.product, channel: null, page: null });
    if (p.usd !== null) {
      c.spend.seen = true;
      c.spend.parts.push(p.usd);
    }
    c.pixel = p.pixelPurchases;
    c.orders = p.ordersIn;
    c.delivered = p.delivered;
  }
  const rank = (v: string | null) => v ?? "￿";
  return [...cells.values()]
    .map((c): AdsDailyRow => ({
      date: c.date, country: c.country, product: c.product, channel: c.channel, page: c.page,
      spend: c.spend.seen && !c.spend.holed ? { amount: sumDecimal(c.spend.parts), currency: "USD" } : null,
      pixel_purchases: c.pixel, oms_orders: c.orders, delivered: c.delivered,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || rank(a.country).localeCompare(rank(b.country)) || rank(a.product).localeCompare(rank(b.product)) || rank(a.channel).localeCompare(rank(b.channel)) || rank(a.page).localeCompare(rank(b.page)));
}

// ───────────────────────────── rounds ─────────────────────────────

export interface RoundRow {
  at: string;
  summary_ar: string | null;
  actions: string[];
}

export interface RunFact {
  startedAt: Date;
  summary: string | null;
}

/** Free text a round wrote: kept when it is clean, dropped (null) when it carries a phone, an e-mail or a secret — never cleaned and sent. */
export const scrubText = (text: string | null | undefined, max = 600): string | null => {
  if (!text) return null;
  const t = text.trim().slice(0, max);
  return t && privacyHits(t).length === 0 ? t : null;
};

/** `actions` stays empty: no table links a round to the changes it made, and a list built by guessing which change belongs to which round would be an invention. */
export const buildRounds = (runs: RunFact[]): RoundRow[] =>
  [...runs].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime()).map((r) => ({ at: r.startedAt.toISOString(), summary_ar: scrubText(r.summary), actions: [] }));

// ───────────────────────────── video_bank ─────────────────────────────

export interface VideoBankRow {
  product: string;
  count: number;
  ready_for_test: number;
}

/** `ready` = a finished video that is not on Meta yet (VideoBankItem.status «ready»): what the owner can send to a test. */
export const READY_FOR_TEST = ["ready"] as const;
/** a dropped video is out of the bank */
export const OUT_OF_BANK = ["dropped"] as const;

export function buildVideoBank(items: { productCode: string; status: string }[]): VideoBankRow[] {
  const by = new Map<string, VideoBankRow>();
  for (const v of items) {
    if ((OUT_OF_BANK as readonly string[]).includes(v.status)) continue;
    const r = by.get(v.productCode) ?? { product: v.productCode, count: 0, ready_for_test: 0 };
    r.count++;
    if ((READY_FOR_TEST as readonly string[]).includes(v.status)) r.ready_for_test++;
    by.set(v.productCode, r);
  }
  return [...by.values()].sort((a, b) => a.product.localeCompare(b.product));
}

// ───────────────────────────── the whole answer ─────────────────────────────

export interface Snapshot {
  system: typeof SYSTEM;
  version: typeof VERSION;
  generated_at: string;
  range: { from: string; to: string };
  data: {
    ads_daily: AdsDailyRow[];
    rounds: RoundRow[];
    video_bank: VideoBankRow[];
    pending_approvals: number;
  };
}

export const buildSnapshot = (i: { now: Date; from: string; to: string; adsDaily: AdsDailyRow[]; rounds: RoundRow[]; videoBank: VideoBankRow[]; pendingApprovals: number }): Snapshot => ({
  system: SYSTEM,
  version: VERSION,
  generated_at: i.now.toISOString(),
  range: { from: i.from, to: i.to },
  data: { ads_daily: i.adsDaily, rounds: i.rounds, video_bank: i.videoBank, pending_approvals: i.pendingApprovals },
});

// ───────────────────────────── the net under the answer ─────────────────────────────

/** Keys that must never appear anywhere in the answer, at any depth (names of customer fields and of secrets). */
export const FORBIDDEN_KEYS = [
  "token", "access_token", "accesstoken", "tokenhash", "secret", "password", "authorization", "apikey", "api_key", "bearer", "key",
  "phone", "mobile", "whatsapp_id", "email", "name", "customer", "customername", "address", "street", "city", "region", "barcode", "ctwa_clid", "psid", "ip", "user_data",
] as const;

/** Throws (with the path) when the answer carries a forbidden key, or a string that looks like a secret, a phone or an e-mail. */
export function assertSafe(value: unknown, path = "$"): void {
  if (typeof value === "string") {
    const hits = privacyHits(value);
    if (hits.length) throw new Error(`command snapshot: ${path} looks like ${hits.join("/")}`);
    return;
  }
  if (Array.isArray(value)) return value.forEach((v, i) => assertSafe(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if ((FORBIDDEN_KEYS as readonly string[]).includes(k.toLowerCase())) throw new Error(`command snapshot: forbidden key «${k}» at ${path}`);
      assertSafe(v, `${path}.${k}`);
    }
  }
}
