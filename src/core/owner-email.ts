/**
 * «بريد المالك» (D193) — the address the site treats as the owner's. Pure: the page and the sign-in both read it from here.
 *
 * Today the address guards ONE thing: on a brand-new system (no account at all) only this address can make the first owner account.
 * It never touches an account that exists: saving it does not give a role, does not take a role away, and does not rename anyone.
 * The site's saved value wins over the server's `OWNER_EMAIL` (the same rule every «الربط» value follows); empty = the server's value, as before.
 */

/** A clean address (lower case, trimmed) or null when the text is not an e-mail. One «@», something on each side, a dot in the domain, no spaces. */
export function cleanOwnerEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s)) return null;
  return s;
}

/** What the sign-in compares against: the site's saved address when there is one, else the server's. null = nobody named. */
export function effectiveOwnerEmail(saved: unknown, env: string | undefined): string | null {
  return cleanOwnerEmail(saved) ?? envOwnerEmail(env);
}

/** The server's value exactly as the sign-in has always read it: trimmed and lower-cased, empty = nobody named (no stricter check, so nothing that worked stops working). */
export function envOwnerEmail(env: string | undefined): string | null {
  const s = env?.trim().toLowerCase();
  return s ? s : null;
}

export type OwnerEmailSource = "site" | "server" | "none";

export interface OwnerEmailView {
  /** what the field shows: the saved address, else the current owner account's address (the default) */
  shown: string;
  /** the address the sign-in uses and where it comes from */
  effective: string | null;
  source: OwnerEmailSource;
  /** the site's saved address (null = never saved) */
  saved: string | null;
  /** the sentence under the field */
  note: string;
}

/** The state of the setting: `account` is the owner account's e-mail read from the users table (never typed into code). */
export function ownerEmailView(input: { saved: unknown; env: string | undefined; account: string | null }): OwnerEmailView {
  const saved = cleanOwnerEmail(input.saved);
  const env = envOwnerEmail(input.env);
  const account = input.account ? input.account.trim().toLowerCase() : null;
  const effective = saved ?? env;
  const source: OwnerEmailSource = saved ? "site" : env ? "server" : "none";
  let note: string;
  if (saved && env && saved !== env) note = "إيميل السيرفر مختلف عن المحفوظ هون. المعتمد هو اللي بالموقع (الموقع بيغلب السيرفر).";
  else if (saved) note = "هاد اللي بيعتمده الموقع كإيميل المالك.";
  else if (env) note = "ما في إيميل محفوظ بالموقع، فالمعتمد هو اللي بإعدادات السيرفر. إذا حفظت هون بيغلب السيرفر.";
  else note = "ما في إيميل محدّد. المكتوب هو إيميل حساب المالك الحالي، وبينعتمد بعد ما تحفظه.";
  return { shown: saved ?? account ?? "", effective, source, saved, note };
}
