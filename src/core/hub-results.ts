/**
 * THE SECOND DOOR OF THE HUB, `GET /api/v1/hub/test-results` (contract docs/HUB_READ_CONTRACT_AR.md §4, `hub-read.v1`) — pure. A row for every (video, country) of the bank: the owner's rule says where each stands, per country.
 *
 * ONE RULE (owner, 14 Dec): a video's status is PER COUNTRY. Syria's comes only from the Syria sheet tab «بنك الفيديوهات» and the Syria ads; Jordan's only from the Jordan sheet and the Jordan ads. A video used in Syria is «new» in Jordan until
 * its own sheet and its own ads say otherwise. Nothing here copies one country's status into the other, and a country whose sheet the owner has not typed has no rows at all (no row is better than a guess).
 *
 * DISPLAY ONLY, like the table it comes from (D270): the verdict rests on the pixel and the owner's own numbers (settings, empty until he types them, never in the repository). It is not a second truth and no decision on the site reads it;
 * `confirmedOrders` is the order system's own figure and is `null` until that attribution exists. `null` anywhere means «unknown», never zero.
 *
 * The rows are built where the bank table is built (the worker, every few hours) and stored as ONE setting row, `bank.videos`; the door reads that copy: no Google call and no per-video query on a request.
 */
import { createHash } from "node:crypto";
import { inArchive, judgeRun, videoState, type AdRun, type BankCountry, type BankSettings, type SheetVideo } from "./bank-table";
import { HUB_SCHEMA, MAX_PAGE, PLAIN, ammanDayStart, type HubPage } from "./hub-read";

export const VERDICTS = ["new", "running", "wronged", "wronged_twice", "succeeded", "failed"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** the stored copy holds at most this many rows (two sheets of the bank's own cap) */
export const MAX_STORED = 10_000;

/** What the owner's rule says about ONE video of ONE country. null = it cannot be told (a word in none of his lists, or a number he has not typed). */
export function verdictOf(sheetWord: string, runs: readonly AdRun[], s: BankSettings): Verdict | null {
  const st = videoState(sheetWord, runs, s);
  if (st === "running") return "running";
  if (st === "won") return "succeeded";
  if (st === "failed") return "failed";
  if (st === "wronged_twice") return "wronged_twice";
  if (st === "unknown") return null;
  // «up»: never tried, or wronged with room left — the runs tell which
  const wronged = runs.filter((r) => !r.active && judgeRun(r, s) === "wronged").length;
  return wronged > 0 ? "wronged" : "new";
}

export interface VideoVerdictRow {
  country: BankCountry;
  product: string;
  number: number;
  verdict: Verdict | null;
  /** the day (UTC days since 1970) the site first saw THIS verdict on this video */
  changedDay: number;
}

const dayOf = (now: Date): number => Math.floor((now.getTime() + 3 * 3_600_000) / 86_400_000); // the Amman day (UTC+3, no daylight saving)

/**
 * One row per video of each sheet, per country, from that country's own sheet and its own ads: archived videos are left out (as in the table), a number twice on a sheet counts once.
 * `prev` is the last stored copy: a video whose verdict did not change keeps its day, so `since` means «changed since».
 */
export function videoVerdicts(sheet: readonly SheetVideo[], runs: readonly AdRun[], s: BankSettings, prev: StoredVideos | null, now: Date): VideoVerdictRow[] {
  const byKey = new Map<string, AdRun[]>();
  for (const r of runs) {
    const k = `${r.country}|${r.product}|${r.number}`;
    (byKey.get(k) ?? byKey.set(k, []).get(k)!).push(r);
  }
  const before = new Map(prev?.rows.map((r) => [`${r.country}|${r.product}|${r.number}`, r]) ?? []);
  const today = dayOf(now);
  const seen = new Set<string>();
  const out: VideoVerdictRow[] = [];
  for (const v of sheet) {
    if (inArchive(s, v.product, v.number)) continue;
    const id = `${v.country}|${v.product}|${v.number}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const verdict = verdictOf(v.status, byKey.get(id) ?? [], s);
    const old = before.get(id);
    out.push({ country: v.country, product: v.product, number: v.number, verdict, changedDay: old && old.verdict === verdict ? old.changedDay : today });
    if (out.length >= MAX_STORED) break;
  }
  return out.sort(byId);
}

type RowId = Pick<VideoVerdictRow, "country" | "product" | "number">;
const byId = (a: RowId, b: RowId): number => (a.country < b.country ? -1 : a.country > b.country ? 1 : a.product < b.product ? -1 : a.product > b.product ? 1 : a.number - b.number);

// ───────────────────────────── the stored copy ─────────────────────────────

/** `bank.videos`: what the door reads. `ruleVersion` is the version of the owner's bank setting the rows were built with. */
export interface StoredVideos {
  builtAt: string | null;
  ruleVersion: number | null;
  rows: VideoVerdictRow[];
}
export const EMPTY_VIDEOS: StoredVideos = { builtAt: null, ruleVersion: null, rows: [] };

const CODE = (v: Verdict | null): number => (v === null ? -1 : VERDICTS.indexOf(v));

/** compact on disk: products once, one small array a row (about ten thousand rows fit one setting row) */
export function packVideos(v: StoredVideos): unknown {
  const products = [...new Set(v.rows.map((r) => r.product))];
  return { builtAt: v.builtAt, ruleVersion: v.ruleVersion, products, rows: v.rows.map((r) => [r.country === "SY" ? 0 : 1, products.indexOf(r.product), r.number, CODE(r.verdict), r.changedDay]) };
}

/** The stored copy as read: every part checked, whatever is wrong is dropped (never guessed). */
export function unpackVideos(raw: unknown): StoredVideos {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const products = Array.isArray(o.products) ? (o.products as unknown[]).map((p) => (typeof p === "string" ? p : "")) : [];
  const rows: VideoVerdictRow[] = [];
  for (const r of Array.isArray(o.rows) ? (o.rows as unknown[]).slice(0, MAX_STORED) : []) {
    if (!Array.isArray(r) || r.length !== 5) continue;
    const [c, pi, n, v, d] = r as unknown[];
    const product = typeof pi === "number" ? products[pi] : undefined;
    if ((c !== 0 && c !== 1) || !product || !PLAIN.test(product) || typeof n !== "number" || !Number.isInteger(n) || n < 0 || typeof v !== "number" || v < -1 || v > 5 || typeof d !== "number" || !Number.isFinite(d)) continue;
    rows.push({ country: c === 0 ? "SY" : "JO", product, number: n, verdict: v === -1 ? null : (VERDICTS[v] ?? null), changedDay: d });
  }
  const iso = typeof o.builtAt === "string" && !Number.isNaN(Date.parse(o.builtAt)) ? o.builtAt : null;
  return { builtAt: iso, ruleVersion: typeof o.ruleVersion === "number" && Number.isInteger(o.ruleVersion) && o.ruleVersion >= 0 ? o.ruleVersion : null, rows: rows.every((r, i) => i === 0 || byId(rows[i - 1]!, r) <= 0) ? rows : rows.sort(byId) };
}

// ───────────────────────────── the door ─────────────────────────────

export interface ResultQuery {
  product: string | null;
  country: BankCountry | null;
  /** start of the Amman day `since` names (an instant), and the day as typed */
  since: Date | null;
  sinceDay: string | null;
  limit: number;
  /** the last row of the previous page, as the order of the rows names it (country, product, number) */
  after: Pick<VideoVerdictRow, "country" | "product" | "number"> | null;
}

const filterKey = (q: Pick<ResultQuery, "product" | "country" | "sinceDay">): string => createHash("sha256").update(JSON.stringify([q.product, q.country, q.sinceDay])).digest("hex").slice(0, 12);

/** The query string of the door. A sentence on a bad one (400), the query on a good one. A cursor is only good for the filters it was made with. */
export function parseResultQuery(sp: URLSearchParams): ResultQuery | string {
  const product = sp.get("product");
  if (product !== null && !PLAIN.test(product)) return "رمز المنتج مش مفهوم";
  const country = sp.get("country");
  if (country !== null && country !== "SY" && country !== "JO") return "البلد لازم يكون SY أو JO";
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
  const q: ResultQuery = { product, country: country as BankCountry | null, since, sinceDay, limit, after: null };
  const rawCursor = sp.get("cursor");
  if (rawCursor) {
    try {
      const o = JSON.parse(Buffer.from(rawCursor, "base64url").toString("utf8")) as { f?: unknown; a?: unknown };
      const a = Array.isArray(o.a) ? (o.a as unknown[]) : [];
      if (o.f !== filterKey(q) || a.length !== 3) return "الـcursor مش لهالفلاتر";
      const [c, p, n] = a;
      if ((c !== "SY" && c !== "JO") || typeof p !== "string" || !PLAIN.test(p) || typeof n !== "number" || !Number.isInteger(n) || n < 0) return "الـcursor مش مفهوم";
      q.after = { country: c, product: p, number: n };
    } catch {
      return "الـcursor مش مفهوم";
    }
  }
  return q;
}

export interface ResultRowOut {
  number: string;
  productCode: string;
  country: BankCountry;
  verdict: Verdict | null;
  /** the day the site first saw this verdict, for a verdict that closes something (wronged, wronged twice, succeeded, failed); null otherwise */
  decidedOn: string | null;
  basis: string;
  /** the order system's confirmed orders for this video: null until that attribution exists */
  confirmedOrders: number | null;
}

const CLOSING: readonly (Verdict | null)[] = ["wronged", "wronged_twice", "succeeded", "failed"];
const dayString = (d: number): string => new Date(d * 86_400_000).toISOString().slice(0, 10);

/** The page: `stored` is the copy of the last build, `now` is when the answer is made. `builtAt` (an addition, the same version) tells the reader how old the copy is: null = never built. */
export function resultPage(q: ResultQuery, stored: StoredVideos, now: Date): HubPage<ResultRowOut> & { builtAt: string | null } {
  const sinceDay = q.since ? dayOf(q.since) : null;
  const basis = `owner_rule_v${stored.ruleVersion ?? 0}`;
  const rows = stored.rows.filter((r) => (!q.product || r.product === q.product) && (!q.country || r.country === q.country) && (sinceDay === null || r.changedDay >= sinceDay) && (!q.after || byId(r, q.after!) > 0));
  const page = rows.slice(0, q.limit);
  const items: ResultRowOut[] = [];
  let skipped = 0;
  for (const r of page) {
    const number = `${r.product}_V${String(r.number).padStart(3, "0")}`;
    if (!PLAIN.test(r.product) || !PLAIN.test(number)) {
      skipped++;
      continue;
    }
    items.push({ number, productCode: r.product, country: r.country, verdict: r.verdict, decidedOn: CLOSING.includes(r.verdict) ? dayString(r.changedDay) : null, basis, confirmedOrders: null });
  }
  const last = page[page.length - 1];
  const nextCursor = rows.length > q.limit && last ? Buffer.from(JSON.stringify({ f: filterKey(q), a: [last.country, last.product, last.number] }), "utf8").toString("base64url") : null;
  return { schema: HUB_SCHEMA, generatedAt: now.toISOString(), items, nextCursor, skipped, builtAt: stored.builtAt };
}
