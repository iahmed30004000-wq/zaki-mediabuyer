/**
 * «النتائج» (v7 · 9-B, D278) — pure. The filters of the results screen as they live in the address, the chips (the types that have a result in the window, in the owner's order), the source label the cards carry and the page cursor.
 * Nothing here reads a database: the server counts and pages, this file says what the words and the order are. No chip is written in code: they come from the types register.
 */
import { createHash } from "node:crypto";
import { ammanDayStart } from "./hub-read";
import { addDays } from "./dates";
import { chipTypes, standingType, typeVisibleTo, type TypeView } from "./result-types";
import type { RoleKey } from "./roles";
import type { ResultPeriod } from "./compare";

/** the four states of the filter (worked out by code and stored with the card; «جديد» is the card state the agent sent) */
export const STATE_FILTERS = ["new", "waiting", "decided", "problem"] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];
export const STATE_FILTER_AR: Record<StateFilter, string> = { new: "جديد", waiting: "بانتظار قرارك", decided: "اتقرّر", problem: "فيها مشكلة" };

export const PAGE_SIZE = 30;
export const SEARCH_MAX = 60;
const KEY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;

export interface ResultFilters {
  type: string | null;
  state: StateFilter | null;
  source: string | null;
  /** v7 · 9-C: a line (a key) or `none` = «بلا خط»: only the results of the tasks that carry it */
  line: string | null;
  /** «طلباتي»: only the tasks the owner himself asked for */
  mine: boolean;
  /** the search words (matched on the server against the title and the type's name) */
  q: string | null;
  cursor: string | null;
}

/** the address → the filters; anything unreadable is left out (never an error page) */
export function parseResultFilters(sp: Record<string, string | undefined>): ResultFilters {
  const q = (sp.q ?? "").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX);
  return {
    type: sp.type && KEY.test(sp.type) ? sp.type : null,
    state: (STATE_FILTERS as readonly string[]).includes(sp.state ?? "") ? (sp.state as StateFilter) : null,
    source: sp.source && KEY.test(sp.source) ? sp.source : null,
    line: sp.line && KEY.test(sp.line) ? sp.line : null,
    mine: sp.mine === "1",
    q: q || null,
    cursor: sp.cursor && sp.cursor.length <= 120 ? sp.cursor : null,
  };
}

/** the window as instants: from 00:00 of the first Amman day to 00:00 of the day after the last */
export function windowOf(p: Pick<ResultPeriod, "from" | "to">): { start: Date; end: Date } {
  const start = ammanDayStart(p.from) ?? new Date(0);
  const end = ammanDayStart(addDays(p.to, 1)) ?? new Date();
  return { start, end };
}

// ───────────────────────────── chips ─────────────────────────────

export interface Chip {
  key: string;
  name: string;
  count: number;
}

/**
 * The chips: one per type that stands (not hidden, not merged, one the role may see) AND has at least one card in the window, in the owner's order, each with its count. A card of a merged type counts under the type it was merged into;
 * `byType` is the database's count per stored type key. «الكل» is the count of every card the role may see, never a sum the screen made by guessing. A card with no type («») is in «الكل» only.
 */
export function chipsOf(types: readonly TypeView[], byType: ReadonlyMap<string, number>, role: RoleKey | null): { all: number; chips: Chip[] } {
  const under = new Map<string, number>();
  let all = 0;
  for (const [key, n] of byType) {
    if (!n) continue;
    if (key === "") {
      all += n;
      continue;
    }
    const t = types.find((x) => x.key === key);
    const end = standingType(types, key);
    // a type is read when it is, AND the type it stands for after a merge is (a merge into a type that needs a capability does not open it)
    if (!t || !end || !typeVisibleTo(role, t) || !typeVisibleTo(role, end)) continue;
    all += n;
    under.set(end.key, (under.get(end.key) ?? 0) + n);
  }
  return { all, chips: chipTypes(types, role).filter((t) => (under.get(t.key) ?? 0) > 0).map((t) => ({ key: t.key, name: t.nameAr, count: under.get(t.key) ?? 0 })) };
}

/** every stored type key a chip stands for: itself and every type merged into it, followed through the chain */
export function keysOfChip(types: readonly TypeView[], chip: string): string[] {
  return types.filter((t) => standingType(types, t.key)?.key === chip).map((t) => t.key);
}

// ───────────────────────────── the source label ─────────────────────────────

export interface SourceName {
  key: string;
  nameAr: string;
  status: string;
  mergedInto: string | null;
  hidden?: boolean;
}

/**
 * «اسم المهمة · اسم المصدر», drawn by code from the stored keys (never an agent's words): «—» for the source when the card named none; a source the owner has not accepted yet reads «مصدر جديد» for everybody but him; more than one source shows the
 * first and «+N». A merged source is followed to the one that stands.
 */
export function sourceLabel(task: string, sourceKeys: readonly string[], sources: readonly SourceName[] | ReadonlyMap<string, SourceName>, role: RoleKey | null): string {
  // a page builds the map once for all its cards and hands it in
  const by = sources instanceof Map ? sources : new Map((sources as readonly SourceName[]).map((s) => [s.key, s]));
  const stand = (k: string): SourceName | null => {
    let cur = by.get(k) ?? null;
    const seen = new Set<string>();
    while (cur?.mergedInto && !seen.has(cur.key)) {
      seen.add(cur.key);
      cur = by.get(cur.mergedInto) ?? cur;
      if (!cur.mergedInto) break;
    }
    return cur;
  };
  const named = [...new Set(sourceKeys.map((k) => stand(k)?.key).filter((k): k is string => !!k))];
  if (!named.length) return `${task} · —`;
  const first = by.get(named[0]!)!;
  // a source the role may not see (not accepted yet, hidden) reads «مصدر جديد», the same predicate the options use
  const word = (first.status !== "accepted" || first.hidden) && role !== "OWNER" && role !== null ? "مصدر جديد" : first.nameAr;
  return `${task} · ${word}${named.length > 1 ? ` +${named.length - 1}` : ""}`;
}

/** D341: the newest run is newer than the newest card by this much (hours) before the page says «اشتغل بس ما بعت بطاقات» */
export const RUN_AHEAD_HOURS = 6;
/** The line under the cards that answers «ليش آخر نتيجة قديمة؟»: null when the cards are as new as the runs (or there is no run). */
export function runAheadWords(x: { runAt: Date; runName: string; cardAt: Date | null } | null, dayWords: (d: Date) => string): string | null {
  if (!x) return null;
  if (x.cardAt && x.runAt.getTime() - x.cardAt.getTime() < RUN_AHEAD_HOURS * 3_600_000) return null;
  return x.cardAt ? `آخر تشغيل مسجّل: «${x.runName}» ${dayWords(x.runAt)}، وآخر بطاقة نتيجة ${dayWords(x.cardAt)}: يعني التشغيلات الأحدث ما بعتت بطاقات (شوفها بـ«قائمة»).` : `في تشغيلات مسجّلة (آخرها «${x.runName}» ${dayWords(x.runAt)}) بس ما في ولا بطاقة نتيجة (شوفها بـ«قائمة»).`;
}

// ───────────────────────────── the page cursor and the address ─────────────────────────────

const filterKey = (f: ResultFilters, p: Pick<ResultPeriod, "from" | "to">): string => createHash("sha256").update(JSON.stringify([f.type, f.state, f.source, f.line, f.mine, f.q, p.from, p.to])).digest("hex").slice(0, 12);

export function encodeCursor(f: ResultFilters, p: Pick<ResultPeriod, "from" | "to">, last: { at: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ f: filterKey(f, p), t: last.at.getTime(), i: last.id }), "utf8").toString("base64url");
}

/** the cursor of the previous page, only if it was made for these filters and this window; else null (the first page) */
export function decodeCursor(f: ResultFilters, p: Pick<ResultPeriod, "from" | "to">): { at: Date; id: string } | null {
  if (!f.cursor) return null;
  try {
    const o = JSON.parse(Buffer.from(f.cursor, "base64url").toString("utf8")) as { f?: unknown; t?: unknown; i?: unknown };
    if (o.f !== filterKey(f, p) || typeof o.t !== "number" || typeof o.i !== "string" || o.i.length > 60) return null;
    // a date Postgres can hold (a forged one is the first page, never an error)
    const at = new Date(o.t);
    return Number.isFinite(at.getTime()) && at.getUTCFullYear() >= 2000 && at.getUTCFullYear() <= 2200 ? { at, id: o.i } : null;
  } catch {
    return null;
  }
}

/** the address of the screen with some filters changed (an empty value takes it away; a page cursor stays only if it is the change); the view and the period stay */
export function resultsAddress(base: Record<string, string | undefined>, change: Record<string, string | undefined> = {}): string {
  const all = { ...base, cursor: undefined, ...change };
  const qs = Object.entries(all)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
    .join("&");
  return `/tasks/results${qs ? `?${qs}` : ""}`;
}
