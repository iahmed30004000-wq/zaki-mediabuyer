/**
 * LEGO · L14 — «لما …»: the triggers that are an event, not a clock. A job whose start piece is an event keeps it on the start node (`slots: { on, detail }`), has no schedule (kind «manual»), and is started by the site when the event happens:
 * a new file in a watched folder, a card marked done, a message that starts with a word, another task that ended, a number that crossed a limit, a goal that fell behind. Pure: the words, the check that an event is sound, and
 * whether one that happened is the one a job waits for. Every firing has a reference of its own (`event:<kind>:<id>`), so the same event never starts the same job twice.
 */
import { parseCond } from "./pieces";

export const EVENT_KINDS = ["file_new", "card_done", "message_word", "task_ended", "number_crossed", "goal_behind"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface EventDef {
  key: EventKind;
  /** the words after «لما» */
  words: string;
  /** what the owner types after it (null: nothing) */
  detail: { label: string; example: string; required: boolean } | null;
  /** where the event comes from (for «جرّبها» and the guide) */
  from: string;
  /** a connection it needs (`ناقصها ربط` when missing) */
  needs?: "drive" | "workspace" | "telegram";
}

export const EVENTS: readonly EventDef[] = [
  { key: "file_new", words: "وصل ملف جديد", detail: { label: "اسم المجلد", example: "الفواتير", required: true }, from: "مجلد على Google Drive", needs: "drive" },
  { key: "card_done", words: "كرت انعلّم منجز", detail: null, from: "كرت من مهام الفريق بالـWorkspace", needs: "workspace" },
  { key: "message_word", words: "وصلت رسالة بتبدأ بكلمة", detail: { label: "الكلمة", example: "تقرير", required: true }, from: "رسالة منك على تيليجرام", needs: "telegram" },
  { key: "task_ended", words: "خلصت مهمة تانية", detail: { label: "مفتاح المهمة", example: "night-round", required: true }, from: "نهاية تشغيل مهمة" },
  { key: "number_crossed", words: "رقم عدّى حد", detail: { label: "الشرط (مثلاً: set:costPerOrder > 6)", example: "set:costPerOrder > 6", required: true }, from: "رقم من أرقام الموقع" },
  { key: "goal_behind", words: "هدف تأخّر", detail: { label: "مفتاح الهدف (فاضي: أي هدف)", example: "orders", required: false }, from: "حالة هدف «متأخرين»" },
];
export const eventDef = (key: string | undefined | null): EventDef | undefined => EVENTS.find((e) => e.key === key);

export interface EventSpec {
  on: string;
  detail?: string;
}

/** «لما وصل ملف جديد «الفواتير»» — the words of the start piece. */
export function eventWords(spec: EventSpec): string {
  const d = eventDef(spec.on);
  if (!d) return "لما …";
  const detail = spec.detail?.trim();
  return detail ? `لما ${d.words} «${detail}»`.slice(0, 120) : `لما ${d.words}`;
}

/** The first thing wrong with an event trigger, in words; null when it is sound. */
export function validateEvent(spec: EventSpec): string | null {
  const d = eventDef(spec.on);
  if (!d) return "اختار شو بيشغّل المهمة";
  const detail = spec.detail?.trim() ?? "";
  if (d.detail?.required && !detail) return `اكتب ${d.detail.label}`;
  if (detail.length > 80) return "التفاصيل طويلة";
  if (d.key === "number_crossed" && parseCond(detail)?.kind !== "metric") return "اكتب الشرط بشكل صح، مثلاً set:costPerOrder > 6";
  if (d.key === "task_ended" && !/^[a-z0-9-]{2,60}$/.test(detail)) return "مفتاح المهمة: حروف إنجليزية صغيرة وأرقام وشرطات";
  if (d.key === "goal_behind" && detail && !/^[a-z][a-z0-9_-]{1,31}$/.test(detail)) return "مفتاح الهدف مش مفهوم";
  return null;
}

/** The start node's `slots` for an event trigger. */
export const eventSlots = (spec: EventSpec): Record<string, string> => ({ on: spec.on, ...(spec.detail?.trim() ? { detail: spec.detail.trim() } : {}) });

/** The event a start node holds (`null` for a clock trigger or anything not sound). */
export function eventOfNode(node: { type: string; slots?: Record<string, string> } | undefined): EventSpec | null {
  if (!node || node.type !== "trigger" || !node.slots?.on || !eventDef(node.slots.on)) return null;
  return { on: node.slots.on, ...(node.slots.detail ? { detail: node.slots.detail } : {}) };
}

/** Is the event that happened the one this trigger waits for? `detail` is what the event carries (a folder, the first word, a task key, a goal key). */
export function eventMatches(spec: EventSpec, happened: { kind: string; detail?: string }): boolean {
  if (spec.on !== happened.kind) return false;
  const want = (spec.detail ?? "").trim().toLowerCase();
  const got = (happened.detail ?? "").trim().toLowerCase();
  if (spec.on === "message_word") return !!want && got.startsWith(want);
  if (spec.on === "number_crossed") return true; // the condition was already checked by whoever fired it
  if (!want) return true;
  return want === got;
}

/** The reference of a run an event starts: the same event is the same run. */
export const eventRef = (kind: string, id: string): string => `event:${kind}:${id}`.slice(0, 80);
