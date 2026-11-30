import { useCan } from "./data";

/** What the «＋» can start. Only what has a real screen is offered: «أمر ساري» is written from the job's page. Each item shows for the roles that hold its capability. `ic` is the mockup's icon name. */
export const PLUS_ITEMS = [
  { key: "new_job", href: "/tasks/new", label: "مهمة جديدة", hint: "احكيها بكلامك، أو من قالب، أو ركّبها قطعة قطعة", cap: "work.create", ic: "plus" },
  { key: "person_task", href: "/tasks/team", label: "مهمة لشخص", hint: "لحدا من الفريق، بموعد", cap: "tasks.manage", ic: "users-three" },
  { key: "launch", href: "/ads", label: "إطلاق حملة", hint: "من صفحة الإعلانات، بزر «＋ إطلاق»", cap: "ads.view", ic: "megaphone" },
] as const;

/** The items of the «＋» this person's role may start. */
export function usePlusItems(): (typeof PLUS_ITEMS)[number][] {
  const caps: Record<string, boolean> = { "work.create": useCan("work.create"), "tasks.manage": useCan("tasks.manage"), "ads.view": useCan("ads.view") };
  return PLUS_ITEMS.filter((i) => caps[i.cap]);
}
