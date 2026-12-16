import type { SlotView } from "@/core/task-slots";
import { startOfJob } from "@/lego/tasks/trig";

/**
 * D340: puts «when it runs» in words on every slot that has a task (the same `startOfJob` the task's own page uses; a start that is an EVENT is not read here, so such a task shows its own words or «بكبسة منك»).
 * A page of the app does this (the server half must not import the lego fence), once for all the pages that draw slot cards.
 */
export function withWhen(views: readonly SlotView[], now: Date): SlotView[] {
  return views.map((v) => (v.task?.start ? { ...v, task: { ...v.task, when: startOfJob(v.task.start, null, now).text } } : v));
}
