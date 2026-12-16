/**
 * D306/D307 · THE TASK SLOTS (pure): every task of the owner's notebook has a slot of its own, grouped in five families (the sections of «المهام»); the ads' own rounds have their own slots inside «الإعلانات».
 * A slot is a place on the screen, never a task: it carries no schedule, no doer and no run, and nothing here creates, switches on or brings back a task the owner wiped (14/12). A slot is «فاضية» until a task with its number exists,
 * «مطفية» while that task is off and «شغّالة» while it is on. The names, numbers and families are the owner's own list (his decisions of 16/12), kept here as DATA that a screen can edit later — no logic reads a name.
 */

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
}

/** The 17 tasks of the owner's notebook (D306), in the order of the families (D307). */
export const TASK_SLOTS: readonly Slot[] = [
  { id: "t36", number: 36, name: "صيد المنتجات التصنيعية وتصميم المنتج", family: "hunt" },
  { id: "t92", number: 92, name: "صيد المنتجات الرقمية", family: "hunt" },
  { id: "t74", number: 74, name: "تسعير منتجات الصين", family: "hunt" },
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
  { id: "a-night", number: null, name: "جولة الليل", family: "ads" },
  { id: "a-night-stop", number: null, name: "جولة التوقيف بالليل", family: "ads" },
  { id: "a-day-stop", number: null, name: "جولة التوقيف الصبح والعصر", family: "ads" },
  { id: "a71", number: 71, name: "مراقبة ردود حملات الرسائل", family: "ads" },
];

export const ALL_SLOTS: readonly Slot[] = [...TASK_SLOTS, ...ADS_SLOTS];

export const isFamilyKey = (v: unknown): v is FamilyKey => typeof v === "string" && (FAMILY_KEYS as readonly string[]).includes(v);
export const slotById = (id: string): Slot | null => ALL_SLOTS.find((s) => s.id === id) ?? null;
export const familyOf = (k: Slot["family"]): Family | null => FAMILIES.find((f) => f.key === k) ?? null;

/** The slots of one family (`null` = every task slot, in the order of the families). */
export function slotsOfFamily(family: FamilyKey | null): Slot[] {
  return TASK_SLOTS.filter((s) => family === null || s.family === family);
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
}

export interface SlotView {
  slot: Slot;
  state: SlotState;
  /** the task that sits in the slot (its page opens from the slot) */
  task: SlotTask | null;
}

/** A slot's state from the tasks that exist. Two tasks with the same number: the one that is on wins, then the first by key (so the answer never depends on the order they came in). A slot with no number is always empty. `null` tasks (the read failed) = «unknown». */
export function viewOf(slot: Slot, tasks: readonly SlotTask[] | null): SlotView {
  if (tasks === null) return { slot, state: "unknown", task: null };
  if (slot.number === null) return { slot, state: "empty", task: null };
  const mine = tasks.filter((t) => t.number === slot.number).sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const task = mine[0] ?? null;
  return { slot, state: task === null ? "empty" : task.enabled ? "on" : "off", task };
}

export const viewsOf = (slots: readonly Slot[], tasks: readonly SlotTask[] | null): SlotView[] => slots.map((s) => viewOf(s, tasks));

/** Where a slot opens: the task's own page when one sits in it, else the slot's own page (the ads' rounds keep theirs inside «الإعلانات», so a role that only has the ads place never meets a closed door). */
export const hrefOfSlot = (v: SlotView): string => (v.task ? `/tasks/${encodeURIComponent(v.task.key)}` : v.slot.family === "ads" ? `/ads/tasks/${v.slot.id}` : `/tasks/slot/${v.slot.id}`);
