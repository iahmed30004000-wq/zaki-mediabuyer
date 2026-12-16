/**
 * D305/D322 · THE «شفناه» LOG OF THE PRODUCT HUNTS (pure): a hunt asks «have I seen this link?» before it brings a product, and marks it once it has.
 * The log keeps ONLY the sha-256 of the link's normalised form (and the plain name of the platform it came from): never the link, never a name, never a price. A link that carries a phone, an e-mail, a key or a login (user:password@) is refused, not stored.
 * Normal form: https or http · host lower-case without `www.` and without the default port · no fragment · tracking parameters left out (utm_*, fbclid, gclid…) · the other parameters sorted · no trailing slash · repeated slashes made one.
 * The two hunts (their names) are the owner's list of D305; a third hunt is a line here, not logic.
 */
import { createHash } from "node:crypto";
import { privacyHits } from "@/gateway/privacy";

export const HUNTS = ["digital", "manufacturing"] as const;
export type Hunt = (typeof HUNTS)[number];
export const isHunt = (v: unknown): v is Hunt => (HUNTS as readonly unknown[]).includes(v);

export const MAX_LINKS_PER_CALL = 50;
export const MAX_LINK_LENGTH = 2000;
/** a technical bound on one hunt's log (a hash and a name: small), so a runaway agent cannot fill the table */
export const MAX_ROWS_PER_HUNT = 200_000;

/** Parameters that say where a visitor came from, not what the page is. */
const TRACKING = /^(utm_[a-z0-9_]*|fbclid|gclid|gbraid|wbraid|msclkid|igshid|mc_cid|mc_eid|ref|ref_src|ref_url|si|spm|_ga|yclid)$/i;

/** The plain name of a platform: letters, digits, `.` `_` `-`, at most 40, starting with a letter or a digit. */
export const SOURCE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export function normalizeLink(raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > MAX_LINK_LENGTH) return null;
  // a key or an e-mail anywhere in the link: refused. A long number is NOT a phone here (an item id in a path is one): the phone check is for the host and the values of the query only
  if (privacyHits(text).some((h) => h !== "phone")) return null;
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  // a login in the address is private: the link is refused, not stored without it
  if (u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (!host || !host.includes(".")) return null;
  const port = (u.protocol === "https:" && u.port === "443") || (u.protocol === "http:" && u.port === "80") ? "" : u.port;
  const path = u.pathname.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1").replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  if (privacyHits(`${host} ${params.map(([, v]) => v).join(" ")}`).length) return null;
  // a hash-bang fragment (#!/p/1) is a page of a single-page site: it stays
  const bang = u.hash.startsWith("#!") ? u.hash.slice(2) : "";
  const query = params.length ? `?${params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}` : "";
  return `${host}${port ? `:${port}` : ""}${path}${query}${bang ? `#!${bang}` : ""}`;
}

/** The hash a link is kept under: the sha-256 of its normal form (hex). null = the link is not one that can be kept. */
export function hashOfLink(raw: string): string | null {
  const n = normalizeLink(raw);
  return n === null ? null : createHash("sha256").update(n, "utf8").digest("hex");
}
