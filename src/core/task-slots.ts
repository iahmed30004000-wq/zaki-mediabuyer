/**
 * D306/D307 · THE TASK SLOTS (pure): every task of the owner's notebook has a slot of its own, grouped in five families (the sections of «المهام»); the ads' own rounds have their own slots inside «الإعلانات».
 * A slot is a place on the screen, never a task: it carries no schedule, no doer and no run, and nothing here creates, switches on or brings back a task the owner wiped (14/12). A slot is «فاضية» until a task with its number exists,
 * «مطفية» while that task is off and «شغّالة» while it is on. The names, numbers and families are the owner's own list (his decisions of 16/12), kept here as DATA that a screen can edit later — no logic reads a name.
 */

import { z } from "zod";

export const FAMILY_KEYS = ["hunt", "pages", "team", "ops", "reports"] as const;
export type FamilyKey = (typeof FAMILY_KEYS)[number];

/** The family's colour is one of the categorical tokens `cat-1…cat-5` (both themes carry them): never a hex. */
export interface Family {
  key: FamilyKey;
  name: string;
  /** the categorical token number, 1..5 */
  tone: 1 | 2 | 3 | 4 | 5;
}

export const FAMILIES: readonly Family[] = [
  { key: "hunt", name: "الصيد", tone: 1 },
  { key: "pages", name: "الصفحات والمؤثرين", tone: 2 },
  { key: "team", name: "البنات والفريق", tone: 3 },
  { key: "ops", name: "التشغيل", tone: 4 },
  { key: "reports", name: "التقارير والفحص", tone: 5 },
];

export interface Slot {
  /** the slot's own id: stable, what an address names */
  id: string;
  /** the number of the task in the owner's notebook (what a task of the site is matched by); null = the ads' rounds that have no number */
  number: number | null;
  name: string;
  family: FamilyKey | "ads";
  /** a task of the site linked to the slot by its key (the owner's choice, or the default of a round that has a known task): wins over the number */
  key?: string;
  /** D340: the two hunts under «الصيد» (the owner's drawing): digital products and manufactured ones; the others have none */
  sub?: "digital" | "manufacturing";
}

/** the names of the two hunts */
export const SUB_AR: Record<NonNullable<Slot["sub"]>, string> = { digital: "رقمية", manufacturing: "تصنيعية" };

/** The 17 tasks of the owner's notebook (D306), in the order of the families (D307). */
export const TASK_SLOTS: readonly Slot[] = [
  { id: "t36", number: 36, name: "صيد المنتجات التصنيعية وتصميم المنتج", family: "hunt", sub: "manufacturing" },
  { id: "t92", number: 92, name: "صيد المنتجات الرقمية", family: "hunt", sub: "digital" },
  { id: "t74", number: 74, name: "تسعير منتجات الصين", family: "hunt", sub: "manufacturing" },
  { id: "t44", number: 44, name: "نشر فيسبوك المسائي", family: "pages" },
  { id: "t58", number: 58, name: "تواصل مشهورات فارا", family: "pages" },
  { id: "t69", number: 69, name: "تقرير المؤثرين", family: "pages" },
  { id: "t62", number: 62, name: "تدريب البنات", family: "team" },
  { id: "t68", number: 68, name: "رسالة البنات المسائية", family: "team" },
  { id: "t99", number: 99, name: "متابعة رسائل البنات وطلباتهن", family: "team" },
  { id: "t101", number: 101, name: "شيك رسالة الفريق المسائية", family: "team" },
  { id: "t61", number: 61, name: "متابعة الشحن", family: "ops" },
  { id: "t38", number: 38, name: "دورة طلبات الشام أبو طلال", family: "ops" },
  { id: "t63", number: 63, name: "الموردين والمصانع", family: "ops" },
  { id: "t49", number: 49, name: "تقرير آخر اليوم", family: "reports" },
  { id: "t83", number: 83, name: "فحص الميديا باير اليومي", family: "reports" },
  { id: "t86", number: 86, name: "شيك جلسات كلود كود", family: "reports" },
  { id: "t73", number: 73, name: "نبض جلسة جوجل", family: "reports" },
];

/** The ads' own rounds (D307): their page is inside «الإعلانات», in the same shape. */
export const ADS_SLOTS: readonly Slot[] = [
  { id: "a-night", number: null, name: "جولة الليل", family: "ads", key: "night-round" },
  { id: "a-night-stop", number: null, name: "جولة التوقيف بالليل", family: "ads" },
  { id: "a-day-stop", number: null, name: "جولة التوقيف الصبح والعصر", family: "ads" },
  { id: "a71", number: 71, name: "مراقبة ردود حملات الرسائل", family: "ads" },
];

export const ALL_SLOTS: readonly Slot[] = [...TASK_SLOTS, ...ADS_SLOTS];

/** What the owner may change of a slot: its name, its family (a task's slot only), the task it is linked to (by key) and its number. Everything else of a slot is the catalogue's. */
export interface SlotOverride {
  name?: string;
  family?: FamilyKey;
  key?: string | null;
  number?: number | null;
}
export type SlotOverrides = Record<string, SlotOverride>;

export const SLOT_NAME_MAX = 60;
const KEY = /^[a-z0-9][a-z0-9-]{1,59}$/;

/** The saved overrides, read safely: only slots the catalogue has, only values that hold (a bad one is left out, never guessed); the ads' rounds keep their family. */
export function overridesOf(raw: unknown): SlotOverrides {
  const out: SlotOverrides = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const slot of ALL_SLOTS) {
    if (!Object.hasOwn(raw, slot.id)) continue;
    const o = (raw as Record<string, unknown>)[slot.id];
    if (!o || typeof o !== "object" || Array.isArray(o)) continue;
    const r = o as Record<string, unknown>;
    const v: SlotOverride = {};
    if (typeof r.name === "string" && r.name.trim() && r.name.trim().length <= SLOT_NAME_MAX) v.name = r.name.trim();
    if (slot.family !== "ads" && isFamilyKey(r.family)) v.family = r.family;
    if (r.key === null || (typeof r.key === "string" && KEY.test(r.key))) v.key = r.key as string | null;
    if (r.number === null || (typeof r.number === "number" && Number.isSafeInteger(r.number) && r.number >= 1 && r.number <= 9999)) v.number = r.number as number | null;
    if (Object.keys(v).length) out[slot.id] = v;
  }
  return out;
}

/** The slots as the owner has them: the catalogue with his names, families and links laid over it. The order and the ids never change. */
export function slotsOf(raw: unknown): { tasks: Slot[]; ads: Slot[]; all: Slot[] } {
  const ov = overridesOf(raw);
  const lay = (s: Slot): Slot => {
    const o = ov[s.id];
    if (!o) return s;
    const out: Slot = { ...s, ...(o.name ? { name: o.name } : {}), ...(o.family ? { family: o.family } : {}) };
    if (o.key !== undefined) {
      if (o.key === null) delete out.key;
      else out.key = o.key;
    }
    if (o.number !== undefined) out.number = o.number;
    return out;
  };
  const tasks = TASK_SLOTS.map(lay);
  const ads = ADS_SLOTS.map(lay);
  return { tasks, ads, all: [...tasks, ...ads] };
}

export const isFamilyKey = (v: unknown): v is FamilyKey => typeof v === "string" && (FAMILY_KEYS as readonly string[]).includes(v);
export const slotById = (id: string, slots: readonly Slot[] = ALL_SLOTS): Slot | null => slots.find((s) => s.id === id) ?? null;
export const familyOf = (k: Slot["family"]): Family | null => FAMILIES.find((f) => f.key === k) ?? null;

/** The slots of one family (`null` = every task slot, in the order of the families). */
export function slotsOfFamily(family: FamilyKey | null, slots: readonly Slot[] = TASK_SLOTS): Slot[] {
  return slots.filter((s) => family === null || s.family === family);
}

/** «unknown»: the tasks could not be read, so nothing is said about the slot (never «empty» on a guess). */
export type SlotState = "empty" | "off" | "on" | "unknown";
export const SLOT_STATE_AR: Record<SlotState, string> = { empty: "فاضية", off: "مطفية", on: "شغّالة", unknown: "—" };

/** What a task of the site is, as far as a slot needs: its number, its key, whether it is on. */
export interface SlotTask {
  key: string;
  name: string;
  number: number | null;
  enabled: boolean;
  /** D340: how it starts, as the task has it (the page puts it in words) */
  start?: { schedule: string | null; scheduleText: string | null; kind: string; runsAt: string | null };
  /** D340: when it runs, in words («كل يوم، 09:00»): put by the page */
  when?: string | null;
}

export interface SlotView {
  slot: Slot;
  state: SlotState;
  /** the task that sits in the slot (its page opens from the slot) */
  task: SlotTask | null;
}

/** A slot's state from the tasks that exist. Two tasks with the same number: the one that is on wins, then the first by key (so the answer never depends on the order they came in). A slot with neither a number nor a key is always empty. `null` tasks (the read failed) = «unknown». */
export function viewOf(slot: Slot, tasks: readonly SlotTask[] | null): SlotView {
  if (tasks === null) return { slot, state: "unknown", task: null };
  if (slot.number === null && !slot.key) return { slot, state: "empty", task: null };
  // a link by key wins over the number
  const mine = tasks.filter((t) => (slot.key ? t.key === slot.key : t.number === slot.number)).sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const task = mine[0] ?? null;
  return { slot, state: task === null ? "empty" : task.enabled ? "on" : "off", task };
}

export const viewsOf = (slots: readonly Slot[], tasks: readonly SlotTask[] | null): SlotView[] => slots.map((s) => viewOf(s, tasks));

/** Where a slot opens: the task's own page when one sits in it, else the slot's own page (the ads' rounds keep theirs inside «الإعلانات», so a role that only has the ads place never meets a closed door). */
export const hrefOfSlot = (v: SlotView): string => (v.task ? `/tasks/${encodeURIComponent(v.task.key)}` : v.slot.family === "ads" ? `/ads/tasks/${v.slot.id}` : `/tasks/slot/${v.slot.id}`);

/** Two slots linked to the same task: a key or a number (of a slot with no key) that two slots share. null = none. */
export function duplicateLink(slots: readonly Slot[]): string | null {
  const seen = new Map<string, string>();
  for (const s of slots) {
    const k = s.key ? `key:${s.key}` : s.number !== null ? `number:${s.number}` : null;
    if (!k) continue;
    const other = seen.get(k);
    if (other) return `«${s.name}» و«${other}» مربوطين بنفس المهمة (${s.key ? `المفتاح ${s.key}` : `الرقم ${s.number}`})`;
    seen.set(k, s.name);
  }
  return null;
}

/** `tasks.slots` as the door takes it: only slots the catalogue has, only the four things the owner may change, nothing else (null = back to the catalogue). */
export const slotOverridesSchema = z
  .record(
    z.string(),
    z.strictObject({
      name: z.string().trim().min(1, "للخانة اسم").max(SLOT_NAME_MAX, `الاسم ${SLOT_NAME_MAX} حرف بالكتير`).optional(),
      family: z.enum(FAMILY_KEYS).optional(),
      key: z.string().regex(KEY, "مفتاح المهمة حروف إنجليزي صغيرة وأرقام وشرطة").nullable().optional(),
      number: z.number().int("رقم صحيح").min(1).max(9999).nullable().optional(),
    }),
  )
  .refine((o) => Object.keys(o).every((id) => ALL_SLOTS.some((s) => s.id === id)), "خانة مش موجودة")
  .refine((o) => Object.entries(o).every(([id, v]) => v.family === undefined || ALL_SLOTS.find((s) => s.id === id)?.family !== "ads"), "جولات الإعلانات ما بتتبدّل عيلتها")
  .refine((o) => duplicateLink(slotsOf(o).all) === null, "خانتين مربوطتين بنفس المهمة")
  .nullable();
