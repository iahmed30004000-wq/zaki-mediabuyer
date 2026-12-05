/**
 * A small cron for «next run» and «tomorrow's runs» (v3 · F, G): five fields — minute hour day-of-month month
 * day-of-week (0 = Sunday) — read on the Amman clock. A star, lists (1,5), ranges (10-22) and steps (a star with a
 * step, or 11-21 with a step of 2). Pure. Day-of-month and day-of-week follow cron's own rule: when both are
 * restricted, either one matches.
 */
const TZ = "Asia/Amman";

interface Parsed {
  minute: number[];
  hour: number[];
  dom: number[] | null;
  month: number[];
  dow: number[] | null;
  /** «/2@2026-11-29»: every N days counted from that Amman day; null: every day that matches */
  every: { days: number; from: number } | null;
}

function everyField(src: string): { days: number; from: number } {
  const m = /^\/(\d{1,2})@(\d{4})-(\d{2})-(\d{2})$/.exec(src);
  const days = m ? Number(m[1]) : 0;
  const from = m ? Date.UTC(Number(m[2]), Number(m[3]) - 1, Number(m[4])) : NaN;
  if (!m || days < 2 || days > 31 || new Date(from).getUTCDate() !== Number(m[4])) throw new Error(`جدول التشغيل: «${src}» مش مفهوم (كل كم يوم ومن أي تاريخ: /2@2026-11-29)`);
  return { days, from };
}

function field(src: string, min: number, max: number, name: string): number[] | null {
  if (src === "*") return null;
  const out = new Set<number>();
  for (const part of src.split(",")) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) throw new Error(`جدول التشغيل: ${name} «${part}» مش مفهوم`);
    const step = m[2] ? Number(m[2]) : 1;
    if (step < 1) throw new Error(`جدول التشغيل: خطوة ${name} لازم ≥ 1`);
    let a: number;
    let b: number;
    if (m[1] === "*") {
      a = min;
      b = max;
    } else if (m[1]!.includes("-")) {
      const [x, y] = m[1]!.split("-").map(Number);
      a = x!;
      b = y!;
    } else {
      a = Number(m[1]);
      b = m[2] ? max : a; // «5/15»: from 5, every 15, to the end
    }
    if (a < min || b > max || a > b) throw new Error(`جدول التشغيل: ${name} خارج المجال ${min}–${max}`);
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return [...out].sort((x, y) => x - y);
}

export function parseCron(expr: string): Parsed {
  const f = expr.trim().split(/\s+/);
  const every = f.length === 6 ? everyField(f.pop()!) : null;
  if (f.length !== 5) throw new Error("جدول التشغيل: لازم 5 خانات (دقيقة ساعة يوم-بالشهر شهر يوم-بالأسبوع)");
  const dow = field(f[4]!, 0, 7, "اليوم بالأسبوع");
  return {
    minute: field(f[0]!, 0, 59, "الدقيقة") ?? Array.from({ length: 60 }, (_, i) => i),
    hour: field(f[1]!, 0, 23, "الساعة") ?? Array.from({ length: 24 }, (_, i) => i),
    dom: field(f[2]!, 1, 31, "اليوم بالشهر"),
    month: field(f[3]!, 1, 12, "الشهر") ?? Array.from({ length: 12 }, (_, i) => i + 1),
    dow: dow ? [...new Set(dow.map((d) => d % 7))].sort((x, y) => x - y) : null,
    every,
  };
}

/** A schedule may be several crons joined by «;» (a task due at 05:00, 06:30 and 08:00, or at another hour on Friday). */
const partsOf = (expr: string): string[] => expr.split(";").map((x) => x.trim());
const MAX_PARTS = 8;

export function isValidCron(expr: string): boolean {
  try {
    const parts = partsOf(expr);
    if (parts.length > MAX_PARTS) return false;
    parts.forEach(parseCron);
    return true;
  } catch {
    return false;
  }
}

/** Amman's offset from UTC at an instant, in minutes. */
// D197: one formatter for the whole process (building one is ~40 µs, and this ran for every minute of every day a schedule walked)
const OFFSET_FORMAT = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
function offsetMinutes(at: number): number {
  const p = Object.fromEntries(OFFSET_FORMAT.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) === 24 ? 0 : Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((local - Math.floor(at / 1000) * 1000) / 60_000);
}

/** The Amman calendar day of an instant: its UTC midnight (so `getUTCDay()` etc. read the Amman weekday). */
function ammanDay(at: number): number {
  const off = offsetMinutes(at) * 60_000;
  const d = new Date(at + off);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** The next `count` runs strictly after `from`, looking at most `horizonDays` ahead. */
export function nextRuns(expr: string, from: Date, count = 1, horizonDays = 14): Date[] {
  const parts = partsOf(expr);
  if (parts.length > 1) {
    const all = parts.flatMap((x) => nextRuns(x, from, count, horizonDays).map((d) => d.getTime()));
    return [...new Set(all)].sort((a, b) => a - b).slice(0, count).map((t) => new Date(t));
  }
  const c = parseCron(parts[0]!);
  const out: Date[] = [];
  const start = from.getTime();
  const day0 = ammanDay(start);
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
    // D197: Amman's offset is the same all day (the zone database says so at both ends of the day) — it is asked once a day, not for every minute; a day that does change it asks for every minute as before
    const dayWall = Date.UTC(day.getUTCFullYear(), month - 1, dom);
    const first = offsetMinutes(dayWall);
    const steady = first === offsetMinutes(dayWall + 86_399_000);
    for (const h of c.hour) {
      for (const m of c.minute) {
        if (out.length >= count) break;
        const wall = Date.UTC(day.getUTCFullYear(), month - 1, dom, h, m);
        const utc = wall - (steady ? first : offsetMinutes(wall)) * 60_000;
        if (utc > start) out.push(new Date(utc));
      }
      if (out.length >= count) break;
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime()).slice(0, count);
}

/** Every run inside [from, to). */
export function runsBetween(expr: string, from: Date, to: Date): Date[] {
  const days = Math.ceil((to.getTime() - from.getTime()) / 86_400_000) + 1;
  return nextRuns(expr, new Date(from.getTime() - 1), 500, days).filter((d) => d < to);
}
