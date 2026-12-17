/**
 * What a person chose on the ads page (D356): which small cards sit on top and in which order, which ad-set cards they hid, and which they pinned on top. Saved per person under `ads.page:<user id>` (the phone and the desktop show the same), read back through
 * the sanitizers so an old or hand-edited value can never break the page. Only that person's own screen changes — nothing here touches Meta or another person.
 */
import type { Prisma } from "@prisma/client";
import { DEFAULT_CARDS, sanitizeCards, type CardKey } from "@/core/ad-groups";
import { DEFAULT_PER_PAGE, sanitizePerPage } from "@/core/ad-groups-page";
import { db } from "./db";

export interface AdsPagePrefs {
  cards: CardKey[];
  hidden: string[];
  pinned: string[];
  /** how many group cards on a page (D366) */
  perPage: number;
}
const keyOf = (userId: string) => `ads.page:${userId}`;
const ID = /^[A-Za-z0-9_-]{3,40}$/;
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, 500) : []);

export function sanitizePrefs(raw: unknown): AdsPagePrefs {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { cards: sanitizeCards(r.cards), hidden: ids(r.hidden), pinned: ids(r.pinned).slice(0, 50), perPage: sanitizePerPage(r.perPage) };
}

export async function loadPagePrefs(userId: string | null): Promise<AdsPagePrefs> {
  if (!userId) return { cards: [...DEFAULT_CARDS], hidden: [], pinned: [], perPage: DEFAULT_PER_PAGE };
  return sanitizePrefs((await db.setting.findUnique({ where: { key: keyOf(userId) } }))?.value);
}

/** merges the parts the person sent over what they had (a part they did not send stays) */
export async function savePagePrefs(userId: string, patch: Partial<Record<keyof AdsPagePrefs, unknown>>): Promise<AdsPagePrefs> {
  const before = await loadPagePrefs(userId);
  const next = sanitizePrefs({ ...before, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) });
  const json = next as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: keyOf(userId) }, create: { key: keyOf(userId), value: json, updatedBy: userId }, update: { value: json, updatedBy: userId, version: { increment: 1 } } });
  return next;
}
