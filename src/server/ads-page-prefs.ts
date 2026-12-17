/**
 * What a person chose on the ads page (D356): which small cards sit on top and in which order, which ad-set cards they hid, and which they pinned on top. Saved per person under `ads.page:<user id>` (the phone and the desktop show the same), read back through
 * the sanitizers so an old or hand-edited value can never break the page. Only that person's own screen changes — nothing here touches Meta or another person.
 */
import type { Prisma } from "@prisma/client";
import { DEFAULT_CARDS, sanitizeCards, type CardKey } from "@/core/ad-groups";
import { DEFAULT_PER_PAGE, sanitizePerPage } from "@/core/ad-groups-page";
import { lastQueryOf, sanitizeLast, shouldRestore, type LastPage } from "@/core/last-filters";
import { db } from "./db";
import { redirect } from "next/navigation";
import { currentCaller } from "./auth";

export interface AdsPagePrefs {
  cards: CardKey[];
  hidden: string[];
  pinned: string[];
  /** how many group cards on a page (D366) */
  perPage: number;
  /** D370: the last filter on each of the three ads tabs (a short text of the address) */
  last: Partial<Record<LastPage, string>>;
}
const keyOf = (userId: string) => `ads.page:${userId}`;
const ID = /^[A-Za-z0-9_-]{3,40}$/;
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, 500) : []);

export function sanitizePrefs(raw: unknown): AdsPagePrefs {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { cards: sanitizeCards(r.cards), hidden: ids(r.hidden), pinned: ids(r.pinned).slice(0, 50), perPage: sanitizePerPage(r.perPage), last: sanitizeLast(r.last) };
}

export async function loadPagePrefs(userId: string | null): Promise<AdsPagePrefs> {
  if (!userId) return { cards: [...DEFAULT_CARDS], hidden: [], pinned: [], perPage: DEFAULT_PER_PAGE, last: {} };
  return sanitizePrefs((await db.setting.findUnique({ where: { key: keyOf(userId) } }))?.value);
}

/** merges the parts the person sent over what they had (a part they did not send stays) */
export async function savePagePrefs(userId: string, patch: Partial<Record<keyof AdsPagePrefs, unknown>>): Promise<AdsPagePrefs> {
  const before = await loadPagePrefs(userId);
  const sent = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  // the last filters are merged per tab (the bank's must not wipe the campaigns')
  const last: Partial<Record<LastPage, string>> = patch.last === undefined ? before.last : { ...before.last, ...sanitizeLast(patch.last) };
  // an empty text takes that tab's remembered filter off («مسح الفلاتر»)
  if (patch.last && typeof patch.last === "object") for (const [k, v] of Object.entries(patch.last as Record<string, unknown>)) if (v === "") delete last[k as LastPage];
  const next = sanitizePrefs({ ...before, ...sent, last });
  const json = next as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: keyOf(userId) }, create: { key: keyOf(userId), value: json, updatedBy: userId }, update: { value: json, updatedBy: userId, version: { increment: 1 } } });
  return next;
}

/**
 * D370 · a tab opened bare (no filter in the address, no «مسح الفلاتر») gets the person's last filter on that tab put back, once, by a redirect that keeps the neutral parts (the country). Demo and signed-out callers are never redirected.
 */
export async function restoreLastFilters(page: LastPage, path: string, search: Record<string, unknown>): Promise<void> {
  if (!shouldRestore(page, search)) return;
  const caller = await currentCaller();
  if (!caller || caller.demo) return;
  const last = (await loadPagePrefs(caller.id)).last[page];
  if (!last) return;
  const keep = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) if (typeof v === "string") keep.set(k, v);
  for (const [k, v] of new URLSearchParams(last)) keep.set(k, v);
  redirect(`${path}?${keep.toString()}`);
}

export { lastQueryOf };
