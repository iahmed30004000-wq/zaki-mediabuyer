/**
 * D197 · the faster `nextRuns` answers exactly what the old one answered. The reference below IS the old algorithm (a formatter built for every minute, the offset asked for every minute, no early stop),
 * run over the same schedules, including the days Amman's clock changed (2021-03-26 and 2021-10-29) where the offset is not the same all day.
 */
import { describe, expect, it } from "vitest";
import { nextRuns, parseCron } from "@/core/cron";

const TZ = "Asia/Amman";
function offsetOld(at: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) === 24 ? 0 : Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((local - Math.floor(at / 1000) * 1000) / 60_000);
}
const ammanDayOld = (at: number) => {
  const d = new Date(at + offsetOld(at) * 60_000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
function nextRunsOld(expr: string, from: Date, count: number, horizonDays: number): Date[] {
  const c = parseCron(expr);
  const out: Date[] = [];
  const start = from.getTime();
  const day0 = ammanDayOld(start);
  for (let i = 0; i <= horizonDays && out.length < count; i++) {
    const day = new Date(day0 + i * 86_400_000);
    const dom = day.getUTCDate();
    const month = day.getUTCMonth() + 1;
    const dow = day.getUTCDay();
    if (!c.month.includes(month)) continue;
    if (c.every) {
      const since = Math.round((day.getTime() - c.every.from) / 86_400_000);
      if (since < 0 || since % c.every.days !== 0) continue;
    }
    const domOk = c.dom ? c.dom.includes(dom) : true;
    const dowOk = c.dow ? c.dow.includes(dow) : true;
    const dayOk = c.dom && c.dow ? domOk || dowOk : domOk && dowOk;
    if (!dayOk) continue;
    for (const h of c.hour) {
      for (const m of c.minute) {
        const wall = Date.UTC(day.getUTCFullYear(), month - 1, dom, h, m);
        const utc = wall - offsetOld(wall) * 60_000;
        if (utc > start && out.length < count) out.push(new Date(utc));
      }
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count);
}

const SCHEDULES = ["*/30 * * * *", "*/5 * * * *", "0 */4 * * *", "43 10 * * *", "0 9,13,21 * * 1-5", "15 8 1,15 * *", "*/10 8-20 * * *", "30 6 * * 0", "0 0 * * *", "59 23 * * *", "0 3 * * * /2@2026-11-29", "0 1 * 3 *"];
const FROMS = ["2026-11-14T00:00:00Z", "2026-12-05T19:00:00Z", "2026-12-05T20:59:30Z", "2026-12-31T21:00:00Z", "2021-03-25T12:00:00Z", "2021-03-25T21:30:00Z", "2021-10-28T20:30:00Z", "2021-10-29T05:00:00Z"];

describe("nextRuns is what it was", () => {
  for (const expr of SCHEDULES) {
    it(`${expr}`, () => {
      for (const f of FROMS) {
        for (const count of [1, 7, 60]) {
          const horizon = count > 7 ? 3 : 14;
          expect(nextRuns(expr, new Date(f), count, horizon).map((d) => d.getTime())).toEqual(nextRunsOld(expr, new Date(f), count, horizon).map((d) => d.getTime()));
        }
      }
    });
  }
});
