/**
 * THE ADS PAGE, TIDIED (D366, the owner's order 17/12: «لسا معجوقة ومش منظمة») — pure. Two things: which groups show by default (the ones that RUN and spent; the stopped ones and the ones that spent nothing are one button away), and the pages of ten.
 * The number of a page is the owner's own (`ads.page:<id>` → `perPage`, changed from «عدّل البطاقات»); 10 to start.
 */
import type { GroupCard, RunFilter } from "./ad-groups";

export const DEFAULT_PER_PAGE = 10;
export const MIN_PER_PAGE = 3;
export const MAX_PER_PAGE = 50;

/** the saved number read safely: a whole number in range, else the starting 10 */
export function sanitizePerPage(raw: unknown): number {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= MIN_PER_PAGE && raw <= MAX_PER_PAGE ? raw : DEFAULT_PER_PAGE;
}

/** the page asked for (`?pg=`), a whole number from 1 */
export function pageOfQuery(v: unknown): number {
  const n = typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : 1;
  return n >= 1 ? n : 1;
}

/**
 * What the list shows by default: the groups that RUN and spent something in the period. The stopped ones and the ones that spent nothing wait behind «اعرض الموقوفة». A person who picked a state on purpose (stopped, hidden, archive…)
 * or pressed the button sees everything the filters pass.
 */
export function defaultView(filtered: readonly GroupCard[], o: { state: RunFilter; showAll: boolean; /** the ones this person pinned: pinned means «keep it in front of me», so they stay whatever their state */ pinned?: readonly string[] }): { shown: GroupCard[]; kept: number } {
  if (o.state !== "all" || o.showAll) return { shown: [...filtered], kept: 0 };
  const shown = filtered.filter((g) => (g.running && (g.spend ?? 0) > 0) || (o.pinned ?? []).includes(g.id));
  return { shown, kept: filtered.length - shown.length };
}

export interface Paged<T> {
  rows: T[];
  page: number;
  pages: number;
  total: number;
}

/** one page of a list: the page asked for is held inside the list (a page past the end is the last one) */
export function paged<T>(list: readonly T[], page: number, per: number): Paged<T> {
  const pages = Math.max(1, Math.ceil(list.length / per));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: list.slice((p - 1) * per, p * per), page: p, pages, total: list.length };
}
