import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import { pushRing, serverTimingLine, type RequestTiming, type TimingRow } from "@/core/server-timing";

/**
 * D205 · the clock of one request. A request that reaches the process runs inside a store (src/instrumentation-node.ts opens it); the database client adds every call's time to it,
 * the layout and the main pages mark their own loads, and the answer carries a `Server-Timing` header. Outside a request (the worker, a test) every function here does nothing.
 * One store and one ring per process, on `globalThis`: the server's bundles would otherwise each get their own copy of this file.
 */
export type TimingStore = { start: number; db: number; queries: number; hits: number; layout: number | null; pageStart: number | null; reads: Map<string, Promise<unknown>> | null };

const g = globalThis as unknown as { __mbTiming?: { als: AsyncLocalStorage<TimingStore>; ring: TimingRow[] } };
const shared = (g.__mbTiming ??= { als: new AsyncLocalStorage<TimingStore>(), ring: [] });

/** `pageRead`: this request is a page (read-only), so the read cache (src/server/read-cache.ts) may be used for it. */
export const newStore = (pageRead = false): TimingStore => ({ start: performance.now(), db: 0, queries: 0, hits: 0, layout: null, pageStart: null, reads: pageRead ? new Map() : null });

export const currentStore = (): TimingStore | undefined => shared.als.getStore();

/** Runs `fn` inside a fresh store. */
export const withTiming = <T>(store: TimingStore, fn: () => T): T => shared.als.run(store, fn);

/** One database call took `ms`. */
export function addDb(ms: number): void {
  const s = shared.als.getStore();
  if (!s) return;
  s.db += ms;
  s.queries += 1;
}

/** Times `fn` as the `layout` of the current request. A second call (a nested layout) adds to the first. */
export async function timed<T>(part: "layout", fn: () => Promise<T>): Promise<T> {
  const s = shared.als.getStore();
  if (!s) return fn();
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    s[part] = (s[part] ?? 0) + (performance.now() - t0);
  }
}

/** The page begins: every page's first line is `requirePage()` (tests/page-guards), so that is where `page` starts. `page` = from here to the first byte — what the page itself (and what it awaits) added after the shell's own start. */
export function markPage(): void {
  const s = shared.als.getStore();
  if (s && s.pageStart === null) s.pageStart = performance.now();
}

export const snapshot = (s: TimingStore): RequestTiming => {
  const now = performance.now();
  return { db: s.db, queries: s.queries, hits: s.hits, layout: s.layout, page: s.pageStart === null ? null : now - s.pageStart, total: now - s.start };
};
export const headerOf = (s: TimingStore): string => serverTimingLine(snapshot(s));

/** First-byte time is set when the header goes out; `done` when the last byte does. */
export function rememberFirstByte(s: TimingStore, row: { method: string; path: string; status: number }, firstByte: RequestTiming, done: number): void {
  pushRing(shared.ring, { ...firstByte, ...row, at: new Date().toISOString(), done, db: s.db, queries: s.queries });
}

export const recentTimings = (): TimingRow[] => shared.ring;
