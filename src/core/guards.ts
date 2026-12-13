/**
 * THE SILENT GUARDS (v7 · step 5, D250) — pure. Two jobs in site code that say nothing until a number crosses a limit the owner typed, then say it ONCE, and say once more when the number is back. No model call, no token spent.
 *
 *   • «حارس حملات الرسائل»: the day's spend of the message campaigns and the replies inbox (people waiting, minutes to the first answer), every two hours inside the working hours.
 *   • «حارس سحب البنات»: a staff member who has not pulled an order for an hour (inside the working hours), told to the supervisor and in one line in the topic. She is named by her CODE («موظفة ٢») — never by
 *     name — until the setting of step 18 exists. It needs the order system's counters (door 1-هـ of site-v7-other-systems.md): until that door exists the guard says so and does nothing else (S4).
 *
 * Every limit and the working hours are typed by the owner on the site; an empty one is never filled in by the code and its number is not judged. A number that could not be read is «—» (null), never zero.
 */
import { ammanClock } from "./dates";

export interface WorkingHours {
  /** «HH:MM» Amman time: the guards speak between these two, never outside */
  from: string;
  until: string;
}

export interface GuardSettings {
  /** null = not typed: the guards stay quiet and say why */
  hours: WorkingHours | null;
  messages: {
    /** today's spend of the message campaigns, in dollars */
    maxSpendUsd: number | null;
    /** people waiting in the replies inbox */
    maxUnanswered: number | null;
    /** minutes to the first answer */
    maxFirstReplyMin: number | null;
  };
  pulls: {
    /** minutes without a pull before the staff member is told; null = not typed: that guard judges nobody */
    quietMin: number | null;
  };
}

export const DEFAULT_GUARDS: GuardSettings = { hours: null, messages: { maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null }, pulls: { quietMin: null } };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const limit = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null);

/** The saved settings; anything that is not a good value is «not typed». */
export function guardSettingsOf(raw: unknown): GuardSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return DEFAULT_GUARDS;
  const o = raw as Record<string, unknown>;
  const h = o.hours && typeof o.hours === "object" && !Array.isArray(o.hours) ? (o.hours as Record<string, unknown>) : null;
  const hours = h && typeof h.from === "string" && typeof h.until === "string" && HHMM.test(h.from) && HHMM.test(h.until) && minutesOf(h.from) < minutesOf(h.until) ? { from: h.from, until: h.until } : null;
  const m = o.messages && typeof o.messages === "object" && !Array.isArray(o.messages) ? (o.messages as Record<string, unknown>) : {};
  const p = o.pulls && typeof o.pulls === "object" && !Array.isArray(o.pulls) ? (o.pulls as Record<string, unknown>) : {};
  return {
    hours,
    messages: { maxSpendUsd: limit(m.maxSpendUsd, 1_000_000), maxUnanswered: limit(m.maxUnanswered, 100_000), maxFirstReplyMin: limit(m.maxFirstReplyMin, 100_000) },
    pulls: { quietMin: limit(p.quietMin, 1_440) },
  };
}

/** Is it inside the working hours now (Amman)? With no hours typed: never. */
export function inWorkingHours(hours: WorkingHours | null, at: Date): boolean {
  if (!hours) return false;
  const { hour, minute } = ammanClock(at);
  const t = hour * 60 + minute;
  return t >= minutesOf(hours.from) && t <= minutesOf(hours.until);
}

export type MessageNumber = "spend" | "unanswered" | "first_reply";

export interface MessageReading {
  key: MessageNumber;
  /** null = could not be read (never zero) */
  value: number | null;
  /** null = the owner has not typed it */
  limit: number | null;
}

export const MESSAGE_WORD: Record<MessageNumber, string> = { spend: "صرف حملات الرسائل اليوم", unanswered: "ناس منتظرة رد بصندوق الرسائل", first_reply: "وقت أول رد" };
const UNIT: Record<MessageNumber, string> = { spend: "دولار", unanswered: "منتظر", first_reply: "دقيقة" };

/** The numbers over their limit; a number that cannot be read or has no limit is judged by nothing. */
export const overOf = (readings: readonly MessageReading[]): MessageNumber[] => readings.filter((r) => r.value !== null && r.limit !== null && r.value > r.limit).map((r) => r.key);

/** One crossing and one return, from the state the last run left: nothing is said while the state does not change. */
export function edges<T extends string | number>(before: readonly T[], now: readonly T[]): { crossed: T[]; back: T[] } {
  const was = new Set(before);
  const is = new Set(now);
  return { crossed: now.filter((k) => !was.has(k)), back: before.filter((k) => !is.has(k)) };
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const arNum = (n: number) => String(Math.trunc(n)).replace(/\d/g, (d) => AR_DIGITS[Number(d)]!);

/** «موظفة ٢»: the code a model and the topic see (never her name). Her number is her place in the sorted list of codes the order system gave. */
export const staffCode = (n: number): string => `موظفة ${arNum(n)}`;

export function crossedSentence(r: MessageReading): string {
  return `${MESSAGE_WORD[r.key]}: ${r.value} ${UNIT[r.key]} وحدّك ${r.limit}`;
}
export function backSentence(r: MessageReading): string {
  return `${MESSAGE_WORD[r.key]} رجع تحت حدّك${r.value !== null ? ` (${r.value} ${UNIT[r.key]})` : ""}`;
}

/** What the order system says about one staff member: when she last pulled an order (null = it could not say), and whether orders are waiting for her to pull. */
export interface PullReading {
  code: number;
  lastPullAt: Date | null;
  /** orders that wait to be pulled (null = the door did not say) */
  waiting: number | null;
}

/** Who has not pulled for `quietMin` minutes while orders wait: only a reading that says both is judged — «could not say» never tells anyone off. */
export function silentStaff(readings: readonly PullReading[], quietMin: number, at: Date): number[] {
  return readings
    .filter((r) => r.lastPullAt !== null && r.waiting !== null && r.waiting > 0 && (at.getTime() - r.lastPullAt.getTime()) / 60_000 >= quietMin)
    .map((r) => r.code)
    .sort((a, b) => a - b);
}

export interface GuardState {
  messages: MessageNumber[];
  pulls: number[];
}
export const EMPTY_GUARD_STATE: GuardState = { messages: [], pulls: [] };

export function guardStateOf(raw: unknown): GuardState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return EMPTY_GUARD_STATE;
  const o = raw as Record<string, unknown>;
  const keys: MessageNumber[] = ["spend", "unanswered", "first_reply"];
  return {
    messages: Array.isArray(o.messages) ? keys.filter((k) => (o.messages as unknown[]).includes(k)) : [],
    pulls: Array.isArray(o.pulls) ? [...new Set((o.pulls as unknown[]).filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n < 1000))].sort((a, b) => a - b) : [],
  };
}
