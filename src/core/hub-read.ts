/**
 * THE MEDIA BUYER AS THE HUB, step H4 (D265) — the doors FOR other systems (contract: docs/HUB_READ_CONTRACT_AR.md, `hub-read.v1`). Pure.
 * One token per consuming system (own prefix `mbr_`, own scopes, never an MCP scope), read only, an explicit field list per door, every row checked
 * before it leaves. The whole thing is OFF until the owner switches it on (setting `hub.read`, default off): off = both doors answer 404 «مطفي».
 *
 * Nothing here reads a database or a clock.
 */
import { createHash } from "node:crypto";
import { privacyHits } from "@/gateway/privacy";

export const HUB_SCHEMA = "hub-read.v1" as const;
export const HUB_PREFIX = "mbr_" as const;
export const HUB_SCOPES = ["hub:read:videos", "hub:read:results", "hub:read:bank"] as const;
export type HubScope = (typeof HUB_SCOPES)[number];
export const isHubScope = (s: unknown): s is HubScope => (HUB_SCOPES as readonly unknown[]).includes(s);
/** a token made for another system carries hub scopes ONLY — never an MCP, handoff, studio or command scope */
export const isHubToken = (scopes: readonly string[]): boolean => scopes.length > 0 && scopes.every(isHubScope);

export interface HubReadSettings {
  on: boolean;
}
export const DEFAULT_HUB_READ: HubReadSettings = { on: false };
export function hubReadOf(raw: unknown): HubReadSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { on: o.on === true };
}

/** technical limits (not business numbers) */
export const MAX_PAGE = 200;
export const RATE_PER_MIN = 30;
export const MAX_LIVE_TOKENS = 5;

/** the same pattern the reader of the Mashhad door uses: a number or a code is letters, digits and `_ . -`, at most 60, starting with a letter or digit */
export const PLAIN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;

export const VIDEO_STATUSES = ["bank", "requested", "ready", "uploaded", "testing", "winner", "fatigued", "dropped"] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export interface VideoQuery {
  statuses: VideoStatus[];
  product: string | null;
  /** start of the Amman day `since` names (as an instant) */
  since: Date | null;
  sinceDay: string | null;
  limit: number;
  cursor: { at: Date; id: string } | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Amman has no daylight saving since 2022: UTC+3 all year. The day `since` names starts at 00:00 there. */
export function ammanDayStart(day: string): Date | null {
  if (!DAY.test(day)) return null;
  const d = new Date(`${day}T00:00:00+03:00`);
  // a day that does not exist (31 Feb) rolls over: it must come back as the same day in Amman
  return Number.isNaN(d.getTime()) || new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10) !== day ? null : d;
}

/** What the filters are, as one short string: a cursor is only good for the filters it was made with. */
const filterKey = (q: Pick<VideoQuery, "statuses" | "product" | "sinceDay">): string => createHash("sha256").update(JSON.stringify([[...q.statuses].sort(), q.product, q.sinceDay])).digest("hex").slice(0, 12);

export function encodeCursor(q: Pick<VideoQuery, "statuses" | "product" | "sinceDay">, last: { updatedAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ f: filterKey(q), t: last.updatedAt.toISOString(), i: last.id }), "utf8").toString("base64url");
}
function decodeCursor(raw: string, q: Pick<VideoQuery, "statuses" | "product" | "sinceDay">): { at: Date; id: string } | string {
  try {
    const o = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { f?: unknown; t?: unknown; i?: unknown };
    const at = typeof o.t === "string" ? new Date(o.t) : null;
    if (o.f !== filterKey(q) || !at || Number.isNaN(at.getTime()) || typeof o.i !== "string" || o.i.length > 64) return "الـcursor مش لهالفلاتر";
    return { at, id: o.i };
  } catch {
    return "الـcursor مش مفهوم";
  }
}

/** The query string of the videos door. A sentence on a bad one (`code` 400), the query on a good one. */
export function parseVideoQuery(sp: URLSearchParams): VideoQuery | string {
  const rawStatus = sp.get("status");
  const statuses: VideoStatus[] = [];
  if (rawStatus) {
    for (const s of rawStatus.split(",")) {
      if (!(VIDEO_STATUSES as readonly string[]).includes(s)) return `الحالة «${s.slice(0, 20)}» مش معروفة`;
      if (!statuses.includes(s as VideoStatus)) statuses.push(s as VideoStatus);
    }
  }
  const product = sp.get("product");
  if (product !== null && !PLAIN.test(product)) return "رمز المنتج مش مفهوم";
  const sinceDay = sp.get("since");
  let since: Date | null = null;
  if (sinceDay !== null) {
    since = ammanDayStart(sinceDay);
    if (!since) return "since لازم يكون تاريخ بشكل YYYY-MM-DD";
  }
  let limit = MAX_PAGE;
  const rawLimit = sp.get("limit");
  if (rawLimit !== null) {
    if (!/^\d{1,4}$/.test(rawLimit) || Number(rawLimit) < 1) return "limit لازم يكون رقم من 1 لـ " + MAX_PAGE;
    limit = Math.min(MAX_PAGE, Number(rawLimit));
  }
  const base = { statuses, product, since, sinceDay, limit, cursor: null as VideoQuery["cursor"] };
  const rawCursor = sp.get("cursor");
  if (rawCursor) {
    const c = decodeCursor(rawCursor, base);
    if (typeof c === "string") return c;
    base.cursor = c;
  }
  return base;
}

export interface VideoRowIn {
  id: string;
  job: string;
  vName: string;
  productCode: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}
export interface VideoRowOut {
  job: string;
  number: string;
  productCode: string;
  status: VideoStatus;
  createdAt: string;
  updatedAt: string;
}

/** The explicit field list (contract §3): nothing else of the row leaves. A row whose names fail the plain pattern is skipped (null). */
export function videoRowOut(r: VideoRowIn): VideoRowOut | null {
  if (!PLAIN.test(r.job) || !PLAIN.test(r.vName) || !PLAIN.test(r.productCode)) return null;
  // a number that reads like a phone or a secret never leaves, even if it is plain letters and digits
  if ([r.job, r.vName, r.productCode].some((f) => privacyHits(f).length)) return null;
  if (!(VIDEO_STATUSES as readonly string[]).includes(r.status)) return null;
  return { job: r.job, number: r.vName, productCode: r.productCode, status: r.status as VideoStatus, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
}

export interface HubPage<T> {
  schema: typeof HUB_SCHEMA;
  generatedAt: string;
  items: T[];
  nextCursor: string | null;
  skipped: number;
}

/** `rows` is the query's answer with ONE extra row asked for: when it came back, there is a next page. */
export function videoPage(q: VideoQuery, rows: VideoRowIn[], now: Date): HubPage<VideoRowOut> {
  const more = rows.length > q.limit;
  const page = more ? rows.slice(0, q.limit) : rows;
  const items: VideoRowOut[] = [];
  let skipped = 0;
  for (const r of page) {
    const o = videoRowOut(r);
    if (o) items.push(o);
    else skipped++;
  }
  const last = page[page.length - 1];
  return { schema: HUB_SCHEMA, generatedAt: now.toISOString(), items, nextCursor: more && last ? encodeCursor(q, last) : null, skipped };
}

// ───────── the bank's progress (B8, contract §5): the bars, not the videos ─────────

export const BANK_STATES = ["new", "in_ad", "success", "wronged", "failed"] as const;

export interface BankProgressIn {
  product: string;
  country: string;
  slots: number | null;
  filled: number;
  counts: Record<(typeof BANK_STATES)[number], number>;
}
export interface BankProgressOut {
  productCode: string;
  country: string;
  slots: number | null;
  filled: number;
  counts: Record<(typeof BANK_STATES)[number], number>;
}

const COUNTRY = /^[A-Z]{2}$/;
const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** The explicit field list of the bank door (contract §5): a product and a country (plain codes), the slots (null = not typed), what fills them and how many videos are in each state. A row that fails a check is skipped, never cut. */
export function bankRowOut(r: BankProgressIn): BankProgressOut | null {
  const product = r.product.toUpperCase();
  const country = r.country.toUpperCase();
  if (!PLAIN.test(product) || !COUNTRY.test(country) || privacyHits(product).length) return null;
  if (!(r.slots === null || whole(r.slots)) || !whole(r.filled)) return null;
  const counts = {} as BankProgressOut["counts"];
  for (const k of BANK_STATES) {
    if (!whole(r.counts[k])) return null;
    counts[k] = r.counts[k];
  }
  return { productCode: product, country, slots: r.slots, filled: r.filled, counts };
}

/** One answer with every bar (the bars are few: a product × a country each, never pages). Rows in a fixed order, so the same bank always gives the same page. */
export function bankPage(rows: readonly BankProgressIn[], now: Date): HubPage<BankProgressOut> {
  const items: BankProgressOut[] = [];
  let skipped = 0;
  for (const r of rows) {
    const o = bankRowOut(r);
    if (o) items.push(o);
    else skipped++;
  }
  items.sort((a, b) => (a.country < b.country ? -1 : a.country > b.country ? 1 : a.productCode < b.productCode ? -1 : a.productCode > b.productCode ? 1 : 0));
  return { schema: HUB_SCHEMA, generatedAt: now.toISOString(), items, nextCursor: null, skipped };
}
