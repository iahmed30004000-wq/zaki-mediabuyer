/**
 * EVERYTHING THAT WAITS FOR HIM, READ ONCE (audit fix A4, D119): the decisions, the runs that stopped or were missed, and the alerts that ask something.
 * The dashboard's «ناطرين قرارك» (its number and its first three) and the page «بانتظارك» both stand on this, so the count and the page never disagree.
 */
import { asksSomething, isUrgent, type HomePlan } from "@/core/home";
import { can } from "@/core/roles";
import type { TodayAlert } from "@/core/today";
import { loadHomeTasks } from "@/lib/tasks-view";
import { loadToday } from "@/lib/today-view";
import type { Caller } from "./auth";
import { taskKeysFor } from "./directory";
import { loadInbox } from "./inbox";

export async function loadNeeds(me: Caller | null, plan: HomePlan, opts: { /** T11 · D180: what belongs under this country (a decision or a stopped run takes its country from its task) */ country?: string | null; /** only what waits on a task without a country */ unplaced?: boolean } = {}) {
  const keys = me && plan.tasks ? await taskKeysFor(me) : [];
  const [decisions, tasks, today] = await Promise.all([me && plan.decisions ? loadInbox(me, opts) : Promise.resolve([]), plan.tasks ? loadHomeTasks(keys, opts) : Promise.resolve(null), loadToday()]);
  const urgent: TodayAlert[] = today.alerts.filter(isUrgent);
  const warns: TodayAlert[] = today.alerts.filter((a) => a.tone === "warn");
  const told: TodayAlert[] = today.alerts.filter((a) => !asksSomething(a));
  const canControl = !!me && !me.demo && can(me.role, "work.control");
  return { decisions, stuck: tasks?.stuck.cards ?? [], urgent, warns, told, canControl };
}
