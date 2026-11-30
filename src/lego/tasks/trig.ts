/**
 * LANE P3-tasks — «إيمتى»: a job's start as the mockup's `Trig` (data.js:152 `mkTrig`, :145 `DAYS`, :146 `TRK`) and back to what the site saves (the PATCH of `/api/workflow/:key`, the same body the old «غيّر الوقت» sends).
 * The words are the mockup's `trigT` (app.js:67). Days: the mockup counts 0 = سبت … 6 = جمعة; the site's cron counts 0 = الأحد — the two helpers below are the only place that knows. Pure: the clock is a parameter.
 */
import { parseCron } from "@/core/cron";
import { addDays, ammanInstant, ammanKey, isKey } from "@/core/dates";
import { HOURLY_EVERY, splitInstant, toCron } from "@/core/job-draft";
import { eventWords, validateEvent, type EventSpec } from "@/core/triggers";
import type { Trig, TrigKind } from "../types";

export const DAYS = ["سبت", "أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة"] as const;
/** The six «إيمتى» kinds with the line under each (data.js:146 `TRK`). */
export const TRK: readonly (readonly [TrigKind, string, string])[] = [
  ["daily", "كل يوم", "بساعة أو أكتر"],
  ["days", "أيام محددة", "متل السبت للخميس"],
  ["every", "كل فترة", "متل كل ساعتين"],
  ["once", "مرة وحدة", "بيوم وساعة"],
  ["event", "لما يصير شي", "ملف وصل، كرت تحرّك"],
  ["manual", "بكبسة مني", "بس لما أشغّلها"],
];
/** The choices of «كل قديش؟»: the site's hourly periods. */
export const EVERY_WORDS = ["ساعة", "ساعتين", "3 ساعات", "4 ساعات", "6 ساعات"] as const;

/** Mockup day (0 = سبت) → the site's weekday (0 = الأحد), and back. */
export const siteDay = (mock: number): number => (mock + 6) % 7;
export const mockDay = (site: number): number => (site + 1) % 7;

const pad = (n: number): string => String(n).padStart(2, "0");
const hm = (h: number, m: number): string => `${pad(h)}:${pad(m)}`;

/** `mkTrig` (data.js:152): the defaults of a start. */
export function mkTrig(o: Partial<Trig> = {}): Trig {
  return { k: "daily", days: [0, 1, 2, 3, 4, 5], times: ["09:00"], every: "ساعتين", from: "10:00", to: "22:00", date: "بكرا", ev: "", ...o };
}

/** «ساعة» · «ساعتين» · «3 ساعات»: the period in words (and the number back). */
export const everyOf = (n: number): string => (n === 1 ? "ساعة" : n === 2 ? "ساعتين" : `${n} ساعات`);
export const everyHours = (words: string): number | null => {
  const i = EVERY_WORDS.indexOf(words as (typeof EVERY_WORDS)[number]);
  return i < 0 ? null : (HOURLY_EVERY as readonly number[])[i]!;
};

/** app.js:64 `daysT`. */
export function daysText(d: readonly number[]): string {
  if (d.length === 7) return "كل الأيام";
  const s = [...d].sort((a, b) => a - b);
  if (s.length > 2 && s.every((x, i) => i === 0 || x === s[i - 1]! + 1)) return `من ال${DAYS[s[0]!]} لل${DAYS[s[s.length - 1]!]}`;
  return s.map((x) => DAYS[x]).join("، ") || "ولا يوم";
}

/** A one-time day as the owner says it: «اليوم» · «بكرا» · «بعد بكرا», else the date itself. */
export function dateWords(date: string, today: string): string {
  if (!isKey(date)) return date;
  if (date === today) return "اليوم";
  if (date === addDays(today, 1)) return "بكرا";
  if (date === addDays(today, 2)) return "بعد بكرا";
  return date;
}

/** app.js:67 `trigT`: «كل يوم، 09:00» · «من السبت للخميس، 14:15 و17:15» · «كل ساعتين من 10:00 لـ22:00» · «مرة وحدة، بكرا 09:00» · «لما وصل ملف جديد» · «بكبسة منك». */
export function trigText(t: Trig, today = ""): string {
  switch (t.k) {
    case "daily":
      return `كل يوم، ${t.times.join(" و")}`;
    case "days":
      return `${daysText(t.days)}، ${t.times.join(" و")}`;
    case "every":
      return `كل ${t.every} من ${t.from} لـ${t.to}`;
    case "once":
      return `مرة وحدة، ${dateWords(t.date, today)} ${t.times[0] ?? ""}`.trim();
    case "event":
      return t.ev ? `لما ${t.ev}` : "لما يصير شي";
    default:
      return "بكبسة منك";
  }
}

/** A cron (Amman clock) as the mockup's start; null when it is not a shape the mockup draws (several minutes, a day of the month…). */
export function trigOfCron(cron: string | null | undefined): Partial<Trig> | null {
  if (!cron) return null;
  let p: ReturnType<typeof parseCron>;
  try {
    p = parseCron(cron);
  } catch {
    return null;
  }
  if (p.dom || p.every || p.month.length !== 12 || p.minute.length !== 1) return null;
  const m = p.minute[0]!;
  const hours = [...p.hour].sort((a, b) => a - b);
  const everyDay = !p.dow || p.dow.length === 7;
  const days = everyDay ? [0, 1, 2, 3, 4, 5, 6] : p.dow!.map(mockDay).sort((a, b) => a - b);
  // a regular period (every 1, 2, 3, 4 or 6 hours, at least three of them) is «كل فترة»
  if (hours.length >= 3) {
    const d = hours[1]! - hours[0]!;
    if ((HOURLY_EVERY as readonly number[]).includes(d) && hours.every((h, i) => i === 0 || h - hours[i - 1]! === d)) return { k: "every", every: everyOf(d), from: hm(hours[0]!, m), to: hm(hours[hours.length - 1]!, m), days };
  }
  return { k: everyDay ? "daily" : "days", times: hours.map((h) => hm(h, m)), days };
}

/** The moment of a one-time job (ISO) as the mockup's `date` (a key) and `times[0]`. */
const onceOf = (runsAt: string | null | undefined): { date: string; time: string } | null => (runsAt ? splitInstant(runsAt) : null);

export interface JobStart {
  schedule: string | null;
  scheduleText: string | null;
  kind: string;
  runsAt: string | null;
}

/**
 * The start of a job as the mockup draws it: `trig` for the chips, `text` for the card's line. An event start («لما …») comes from the start node (`eventOfNode`), a clock from the cron, a one-time job from `runsAt`.
 * When the clock is a shape the mockup cannot draw, `trig.k` stays `manual` for the chips but `text` is the job's own words (`scheduleText`), never a guess; `known` says which.
 */
export function startOfJob(job: JobStart, event: EventSpec | null, now: Date): { trig: Trig; text: string; known: boolean } {
  const today = ammanKey(now);
  if (event) {
    const ev = eventWords(event).replace(/^لما /, "");
    const trig = mkTrig({ k: "event", ev });
    return { trig, text: trigText(trig, today), known: true };
  }
  if (job.kind === "once" || (job.runsAt && !job.schedule)) {
    const o = onceOf(job.runsAt);
    if (o) {
      const trig = mkTrig({ k: "once", date: o.date, times: [o.time] });
      return { trig, text: trigText(trig, today), known: true };
    }
    return { trig: mkTrig({ k: "manual" }), text: job.scheduleText?.trim() || "مرة وحدة", known: false };
  }
  const fromCron = trigOfCron(job.schedule);
  if (fromCron) {
    const trig = mkTrig(fromCron);
    return { trig, text: trigText(trig, today), known: true };
  }
  if (!job.schedule && job.kind !== "recurring" && job.kind !== "window") return { trig: mkTrig({ k: "manual" }), text: "بكبسة منك", known: true };
  return { trig: mkTrig({ k: "manual" }), text: job.scheduleText?.trim() || (job.schedule ? "بجدول خاص" : "بكبسة منك"), known: false };
}

/** The cron a start means: one clock minute shared by every hour of the list (a cron has one minute field); null with the reason in `error`. */
export function cronOfTrig(t: Trig, now: Date): { ok: true; cron: string } | { ok: false; error: string } {
  if (t.k === "every") {
    const n = everyHours(t.every);
    if (!n) return { ok: false, error: "اختار كل قديش من القايمة" };
    const cron = toCron({ kind: "hourly", from: t.from, to: t.to, everyHours: n as (typeof HOURLY_EVERY)[number] }, now);
    return cron ? { ok: true, cron } : { ok: false, error: "الوقت مش مضبوط — راجع الساعات" };
  }
  const times = [...new Set(t.times)].sort();
  if (!times.length || !times.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x))) return { ok: false, error: "الوقت مش مضبوط — راجع الساعات" };
  const mins = new Set(times.map((x) => x.slice(3)));
  if (mins.size > 1) return { ok: false, error: "الساعات لازم تكون بنفس الدقيقة (مثلاً 09:30 و14:30)" };
  const hours = times.map((x) => Number(x.slice(0, 2)));
  const dow = t.k === "days" ? [...new Set(t.days)].map(siteDay).sort((a, b) => a - b) : null;
  if (t.k === "days" && !dow!.length) return { ok: false, error: "اختار يوم واحد على الأقل" };
  return { ok: true, cron: `${Number([...mins][0])} ${hours.join(",")} * * ${dow && dow.length < 7 ? dow.join(",") : "*"}` };
}

/** The PATCH body of `/api/workflow/:key` for a new start (the same bodies the old «غيّر الوقت» sends); or the sentence that says what is wrong. */
export function startPatch(t: Trig, ev: EventSpec | null, opts: { now: Date; wasEvent: boolean }): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  const today = ammanKey(opts.now);
  const text = trigText(t, today).slice(0, 120);
  const offEvent = opts.wasEvent ? { event: null } : {};
  if (t.k === "event") {
    if (!ev) return { ok: false, error: "اختار شو بيشغّل المهمة" };
    const bad = validateEvent(ev);
    return bad ? { ok: false, error: bad } : { ok: true, body: { event: ev } };
  }
  if (t.k === "manual") return { ok: true, body: { schedule: null, scheduleText: "بكبسة مني", kind: "manual", runsAt: null, ...offEvent } };
  if (t.k === "once") {
    const at = isKey(t.date) ? ammanInstant(t.date, t.times[0] ?? "") : null;
    if (!at || at.getTime() <= opts.now.getTime()) return { ok: false, error: "هالموعد فات — اختار يوم وساعة جاية" };
    return { ok: true, body: { kind: "once", schedule: null, runsAt: at.toISOString(), scheduleText: text, ...offEvent } };
  }
  const c = cronOfTrig(t, opts.now);
  if (!c.ok) return c;
  return { ok: true, body: { schedule: c.cron, scheduleText: text, kind: "recurring", runsAt: null, ...offEvent } };
}
