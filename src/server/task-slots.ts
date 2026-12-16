/** D306/D307 · the tasks that sit in the slots: one read of the tasks that carry a slot's number. Nothing is written, nothing is created. */
import { ALL_SLOTS, type SlotTask } from "@/core/task-slots";
import { db } from "./db";

export async function loadSlotTasks(): Promise<SlotTask[]> {
  const numbers = [...new Set(ALL_SLOTS.map((s) => s.number).filter((n): n is number => n !== null))];
  const rows = await db.workflow.findMany({ where: { archivedAt: null, number: { in: numbers } }, select: { key: true, name: true, number: true, enabled: true }, orderBy: { key: "asc" }, take: 200 });
  return rows.map((r) => ({ key: r.key, name: r.name, number: r.number, enabled: r.enabled }));
}
