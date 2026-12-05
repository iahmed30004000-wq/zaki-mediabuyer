import { db } from "./db";
import { addDays } from "@/core/dates";
import { getSetting } from "./settings";
import { readCoverage } from "@/core/coverage";

/**
 * D202 · the daily spend the site holds (the ad rows, with the residual ones) against Meta's own total of the day (`level=account`, kept by the pull), per day and currency — for `/api/health` (owner only),
 * so «الموقع مقابل ميتا» can be read from the live system. `diff` is site − Meta: zero (to the cent) means the day is whole. Also which days each account was really pulled for.
 */
export async function loadSpendCheck(opts: { now?: Date; days?: number } = {}) {
  const today = (opts.now ?? new Date()).toISOString().slice(0, 10);
  const from = addDays(today, -(opts.days ?? 14));
  const rows = await db.insightDaily.groupBy({ by: ["date", "level", "currency"], where: { date: { gte: new Date(`${from}T00:00:00Z`) }, level: { in: ["ad", "account"] } }, _sum: { spend: true } });
  const book = new Map<string, { site: number; meta: number }>();
  for (const r of rows) {
    const key = `${r.date.toISOString().slice(0, 10)}|${r.currency ?? "?"}`;
    const cur = book.get(key) ?? { site: 0, meta: 0 };
    const v = Number(r._sum.spend ?? 0);
    if (r.level === "ad") cur.site += v;
    else cur.meta += v;
    book.set(key, cur);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const days = [...book.entries()]
    .map(([k, v]) => {
      const [day, currency] = k.split("|") as [string, string];
      return { day, currency, site: r2(v.site), meta: r2(v.meta), diff: r2(v.site - v.meta) };
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.currency.localeCompare(b.currency));
  const coverage = readCoverage(await getSetting("meta.coverage").catch(() => ({})));
  return { from, days, coverage };
}
