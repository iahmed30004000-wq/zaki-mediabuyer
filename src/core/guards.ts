/**
 * THE SILENT GUARD (v7 · step 5, D250; the girls' pull guard was cancelled by the owner on 13 Dec, D253 and D254) — pure. A job in site code that says nothing until a number crosses a limit the owner typed, then says it ONCE, and says once more when the number is back. No model call, no token spent.
 *
 *   • «حارس حملات الرسائل»: the day's spend of the message campaigns and the replies inbox (people waiting, minutes to the first answer), every two hours inside the working hours.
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
}

export const DEFAULT_GUARDS: GuardSettings = { hours: null, messages: { maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null } };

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
  return {
    hours,
    messages: { maxSpendUsd: limit(m.maxSpendUsd, 1_000_000), maxUnanswered: limit(m.maxUnanswered, 100_000), maxFirstReplyMin: limit(m.maxFirstReplyMin, 100_000) },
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

export function crossedSentence(r: MessageReading): string {
  return `${MESSAGE_WORD[r.key]}: ${r.value} ${UNIT[r.key]} وحدّك ${r.limit}`;
}
export function backSentence(r: MessageReading): string {
  return `${MESSAGE_WORD[r.key]} رجع تحت حدّك${r.value !== null ? ` (${r.value} ${UNIT[r.key]})` : ""}`;
}

export interface GuardState {
  messages: MessageNumber[];
}
export const EMPTY_GUARD_STATE: GuardState = { messages: [] };

export function guardStateOf(raw: unknown): GuardState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return EMPTY_GUARD_STATE;
  const o = raw as Record<string, unknown>;
  const keys: MessageNumber[] = ["spend", "unanswered", "first_reply"];
  return {
    messages: Array.isArray(o.messages) ? keys.filter((k) => (o.messages as unknown[]).includes(k)) : [],
  };
}
