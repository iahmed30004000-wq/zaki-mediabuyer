/** D306/D307 · the tasks that sit in the slots: one read of the tasks that carry a slot's number or key. Nothing is written, nothing is created. */
import { slotsOf, type Slot, type SlotTask } from "@/core/task-slots";
import { db } from "./db";
import { getSetting } from "./settings";

/** The slots as the owner has them (his names, families and links over the catalogue). */
export async function loadSlots(): Promise<{ tasks: Slot[]; ads: Slot[]; all: Slot[] }> {
  return slotsOf(await getSetting("tasks.slots"));
}

export async function loadSlotTasks(slots?: readonly Slot[]): Promise<SlotTask[]> {
  const all = slots ?? (await loadSlots()).all;
  const numbers = [...new Set(all.filter((s) => !s.key).map((s) => s.number).filter((n): n is number => n !== null))];
  const keys = [...new Set(all.map((s) => s.key).filter((k): k is string => !!k))];
  const rows = await db.workflow.findMany({ where: { archivedAt: null, OR: [{ number: { in: numbers } }, { key: { in: keys } }] }, select: { key: true, name: true, number: true, enabled: true, schedule: true, scheduleText: true, kind: true, runsAt: true }, orderBy: { key: "asc" }, take: 200 });
  // D340: the card says when the task runs (the page turns this into words, the same words as the task's own page)
  return rows.map((r) => ({ key: r.key, name: r.name, number: r.number, enabled: r.enabled, start: { schedule: r.schedule, scheduleText: r.scheduleText, kind: r.kind, runsAt: r.runsAt?.toISOString() ?? null } }));
}

/** What the pages read: the slots as the owner has them, and the tasks that sit in them (`null` = the tasks could not be read: every slot says «—»). */
export async function loadSlotView(readTasks = true): Promise<{ slots: { tasks: Slot[]; ads: Slot[]; all: Slot[] }; tasks: SlotTask[] | null }> {
  // the demo reads nothing of the owner's (his names are not part of what it shows), and a setting that cannot be read leaves the catalogue
  if (!readTasks) return { slots: slotsOf(null), tasks: [] };
  const slots = await loadSlots().catch(() => slotsOf(null));
  return { slots, tasks: await loadSlotTasks(slots.all).catch(() => null) };
}
