/**
 * «الأيام» (D133), pure. A task may say what is different on each day of the week: a line and steps that go into that day's run, added to its steps or in
 * their place. A day that has no entry is a day the task does not run. A task may also carry a rotation of topics: one a day, none repeated until all are done.
 * A task with no «الأيام» runs as its schedule says, as before. Days are the days of Amman.
 */
import { z } from "zod";
import { ammanKey, keyMs } from "./dates";

/** 0 = Sunday … 6 = Saturday; the week is read from Saturday */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;
export const WEEKDAY_AR: Record<number, string> = { 6: "السبت", 0: "الأحد", 1: "الاثنين", 2: "الثلاثاء", 3: "الأربعاء", 4: "الخميس", 5: "الجمعة" };

const line = (n: number) => z.string().trim().min(1).max(n);
const Day = z
  .object({
    text: line(1200).optional(),
    steps: z.array(line(200)).max(20).optional(),
    /** true: these steps are the whole run of that day, in place of the task's own */
    instead: z.boolean().optional(),
  })
  .strict();
export const WeekSchema = z
  .object({
    days: z.record(z.string().regex(/^[0-6]$/), Day).refine((d) => Object.keys(d).length > 0, "يوم واحد على الأقل"),
    topics: z
      .object({
        list: z.array(line(40)).min(1).max(40),
        /** the date the first topic of the list is on */
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        /** weekdays that take no topic: the turn waits */
        skip: z.array(z.number().int().min(0).max(6)).max(6),
        /** weekdays that show no topic while the turn moves on (another task of the same rotation works that day) */
        hide: z.array(z.number().int().min(0).max(6)).max(6).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type Week = z.infer<typeof WeekSchema>;
export type WeekDay = z.infer<typeof Day>;

/** What is stored, or null when the task has no «الأيام» (or what is stored cannot be read: it then runs as before). */
export function readWeek(value: unknown): Week | null {
  const r = WeekSchema.safeParse(value);
  return r.success ? r.data : null;
}

export const weekdayOfKey = (key: string): number => new Date(keyMs(key)).getUTCDay();
export const weekdayOf = (at: Date): number => weekdayOfKey(ammanKey(at));

/** The weekdays the task runs on, or null for «as the schedule says». */
export function runDays(value: unknown): number[] | null {
  const w = readWeek(value);
  return w ? Object.keys(w.days).map(Number) : null;
}

const DAY_MS = 86_400_000;

/** The topic of a date, or null when the task has none or that weekday takes none. */
export function topicOf(week: Week | null, key: string): string | null {
  const t = week?.topics;
  if (!t || t.skip.includes(weekdayOfKey(key)) || t.hide?.includes(weekdayOfKey(key)) || t.skip.length >= 7) return null;
  const days = Math.round((keyMs(key) - keyMs(t.from)) / DAY_MS);
  if (Math.abs(days) > 40_000) return null;
  // how many topic days lie between the first date and this one (backwards for an earlier date)
  let index = 0;
  const step = days >= 0 ? 1 : -1;
  for (let i = 0; i !== days; i += step) {
    const probe = weekdayOfKey(t.from) + (step > 0 ? i + 1 : i - 1);
    if (!t.skip.includes(((probe % 7) + 7) % 7)) index += step;
  }
  return t.list[((index % t.list.length) + t.list.length) % t.list.length]!;
}

export interface DayBlock {
  weekday: number;
  name: string;
  /** false: the task does not run on this day */
  runs: boolean;
  topic: string | null;
  text: string | null;
  steps: string[];
  instead: boolean;
}

/** What a run of the date is given, or null for a task with no «الأيام». */
export function dayBlock(value: unknown, at: Date): DayBlock | null {
  const week = readWeek(value);
  if (!week) return null;
  const key = ammanKey(at);
  const weekday = weekdayOfKey(key);
  const d = week.days[String(weekday) as keyof Week["days"]];
  return { weekday, name: WEEKDAY_AR[weekday]!, runs: !!d, topic: topicOf(week, key), text: d?.text ?? null, steps: d?.steps ?? [], instead: !!d?.instead };
}

export interface FlowStep {
  title: string;
  /** the first clock the step names («05:00»), when it names one */
  time: string | null;
  /** true: this step is the day's, not one of the task's own */
  ofDay: boolean;
}

const CLOCK = /(?<![\d:])([01]?\d|2[0-3]):[0-5]\d(?![\d:])/;

/** The line of work of one weekday, in order: the task's own steps and then the day's, or the day's alone in their place. A day the task does not run has none. */
export function dayFlow(base: readonly string[], week: Week | null, weekday: number): FlowStep[] {
  const entry = week?.days[String(weekday) as keyof Week["days"]];
  if (week && !entry) return [];
  const step = (title: string, ofDay: boolean): FlowStep => ({ title, time: CLOCK.exec(title)?.[0] ?? null, ofDay });
  const extra = (entry?.steps ?? []).map((s) => step(s, true));
  return entry?.instead && extra.length ? extra : [...base.map((s) => step(s, false)), ...extra];
}

/** The same, as the lines an executor reads. */
export function dayText(b: DayBlock): string {
  if (!b.runs) return `${b.name}: هالمهمة ما بتشتغل اليوم.`;
  return [
    `اليوم ${b.name}${b.topic ? ` · موضوع اليوم: ${b.topic}` : ""}`,
    ...(b.text ? [b.text] : []),
    ...(b.steps.length ? [b.instead ? "خطوات اليوم (بدل الخطوات المعتادة):" : "زيادة اليوم:", ...b.steps.map((s, i) => `${i + 1}) ${s}`)] : []),
  ].join("\n");
}
