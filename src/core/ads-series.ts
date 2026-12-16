/** The daily line of an ad set (D356, «رسم بياني»): the last days' spend and the pixel's purchases, oldest first; a day with no row is a gap (null), never a zero. Pure. */
export interface SeriesDay {
  day: string;
  spend: number | null;
  purchases: number | null;
}

/** `days` days ending at `last` (YYYY-MM-DD), each filled from the rows or left null */
export function seriesOf(last: string, days: number, rows: readonly { day: string; spend: number | null; purchases: number }[]): SeriesDay[] {
  const by = new Map<string, { spend: number | null; purchases: number }>();
  for (const r of rows) {
    const cur = by.get(r.day);
    by.set(r.day, { spend: cur === undefined ? r.spend : cur.spend === null || r.spend === null ? null : cur.spend + r.spend, purchases: (cur?.purchases ?? 0) + r.purchases });
  }
  const out: SeriesDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(`${last}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    const day = d.toISOString().slice(0, 10);
    const r = by.get(day);
    out.push({ day, spend: r ? (r.spend === null ? null : Math.round(r.spend * 100) / 100) : null, purchases: r ? r.purchases : null });
  }
  return out;
}
