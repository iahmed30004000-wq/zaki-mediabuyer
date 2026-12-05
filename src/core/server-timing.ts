/**
 * D205 · what one request spent its time on, said in the standard `Server-Timing` header (so `curl -D-` and the browser's network panel both show it).
 * Pure: the shape of the line and of the ring, nothing about HTTP. The store that fills it is src/server/timing.ts.
 *
 *   db      the sum of the database calls the request made (they may overlap each other, so it can be more than `total`)
 *   hits    how many reads were answered from the read cache instead of the database (src/server/read-cache.ts) — they are NOT in `queries`
 *   layout  the shell's own loads (the session, the header's lists, the inbox count) — before its page may show
 *   page    from the page's first line (`requirePage()`) to the first byte — what the page adds on top of the shell's start
 *   total   from the request reaching the process to the first byte leaving (a page that streams is «total» at its shell, not at its last piece)
 *   done    from the request reaching the process to the last byte (only in the ring, never in the header: the header is sent before it is known)
 */
export type RequestTiming = { db: number; queries: number; hits: number; layout: number | null; page: number | null; total: number };

export type TimingRow = RequestTiming & { at: string; method: string; path: string; status: number; done: number | null };

const ms = (n: number) => Math.round(n * 10) / 10;

/** The header's value. A part that was not measured (a route with no layout) is left out, never written as 0. */
export function serverTimingLine(t: RequestTiming): string {
  const parts = [`db;dur=${ms(t.db)};desc="${t.queries} queries${t.hits ? `, ${t.hits} cached` : ""}"`];
  if (t.layout !== null) parts.push(`layout;dur=${ms(t.layout)}`);
  if (t.page !== null) parts.push(`page;dur=${ms(t.page)}`);
  parts.push(`total;dur=${ms(t.total)}`);
  return parts.join(", ");
}

/** Addresses that are only files: they are never measured (the header would only be noise on every stylesheet). */
export function isMeasured(path: string): boolean {
  return !/^\/(_next\/|icons\/|brand\/|fonts\/|world\/|favicon|manifest\.webmanifest|sw\.js)/.test(path);
}

/** The path without its query (a query may carry a name or a number), and with ids shortened so the ring groups by screen. */
export function timingPath(url: string): string {
  const path = url.split("?")[0] ?? "/";
  return path.replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "/:id").replace(/\/c[a-z0-9]{24}\b/g, "/:id").slice(0, 120);
}

/** A ring that keeps the last `size` rows, newest first. */
export function pushRing<T>(ring: T[], row: T, size = 60): T[] {
  ring.unshift(row);
  if (ring.length > size) ring.length = size;
  return ring;
}

/** For `/api/health`: per screen, how many requests the ring holds and the slowest and the middle first-byte time (the ring is small — this is a quick reading, not a statistic). */
export function timingSummary(rows: TimingRow[]) {
  const by = new Map<string, TimingRow[]>();
  for (const r of rows) by.set(`${r.method} ${r.path}`, [...(by.get(`${r.method} ${r.path}`) ?? []), r]);
  return [...by.entries()]
    .map(([key, list]) => {
      const totals = list.map((r) => r.total).sort((a, b) => a - b);
      return { route: key, n: list.length, median: ms(totals[Math.floor((totals.length - 1) / 2)]!), max: ms(totals[totals.length - 1]!) };
    })
    .sort((a, b) => b.max - a.max);
}
