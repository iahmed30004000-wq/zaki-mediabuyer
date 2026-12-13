/**
 * EVERYTHING THAT WAITS FOR HIM, READ ONCE (audit fix A4, D119): the decisions, the runs that stopped or were missed, and the alerts that ask something.
 * The dashboard's «بانتظار قرارك» (its number and its first three) and the page «بانتظارك» both stand on this, so the count and the page never disagree.
 */
import { cache } from "react";
import { isQuietAccountAlert } from "@/core/account-safety";
import { asksSomething, isUrgent, type HomePlan } from "@/core/home";
import { can } from "@/core/roles";
import type { TodayAlert } from "@/core/today";
import { loadHomeTasks } from "@/lib/tasks-view";
import { loadHomeAlerts, readStoredNeeds } from "./dash-snapshot";
import type { Caller } from "./auth";
import { quietShutAccounts, type QuietAccount } from "./account-activity";
import { taskKeysFor } from "./directory";
import { dashMemo } from "./dash-memo";
import { loadInbox } from "./inbox";

/** D199: the shut accounts that spent nothing in 30 days, read once per request (the page asks twice: for the country and for «بلا بلد») */
const quietOfRequest = cache(async (): Promise<QuietAccount[]> => quietShutAccounts().catch(() => []));

/** D213: kept 4 s per person and option set (dropped at once by any write this process makes) — the dashboard and «بانتظارك» both read it. */
export async function loadNeeds(me: Caller | null, plan: HomePlan, opts: { /** T11 · D180: what belongs under this country (a decision or a stopped run takes its country from its task) */ country?: string | null; /** only what waits on a task without a country */ unplaced?: boolean } = {}): Promise<Needs> {
  // D215: the owner's first screen reads what the worker kept a minute ago (one question) while nothing of his own was written since; any other role, or no good summary, reads as before
  if (me && me.role === "OWNER" && !me.demo && plan.decisions && plan.tasks) {
    const kept = await readStoredNeeds(opts);
    if (kept) return { ...kept, canControl: can(me.role, "work.control") };
  }
  return dashMemo("needs", me, `${opts.country ?? ""}:${opts.unplaced ? 1 : 0}`, () => computeNeeds(me, plan, opts));
}

/** What waits for him, read now. */
export async function computeNeeds(me: Caller | null, plan: HomePlan, opts: { country?: string | null; unplaced?: boolean }) {
  const keys = me && plan.tasks ? await taskKeysFor(me) : [];
  const [decisions, tasks, today, quiet] = await Promise.all([me && plan.decisions ? loadInbox(me, opts) : Promise.resolve([]), plan.tasks ? loadHomeTasks(keys, opts) : Promise.resolve(null), loadHomeAlerts(), quietOfRequest()]);
  // D199: an alert for a shut account that spent nothing is not an alert — it is the grey line «حسابات معطّلة (N)»
  const alerts = today.filter((a) => !isQuietAccountAlert(a, quiet));
  const urgent: TodayAlert[] = alerts.filter(isUrgent);
  const warns: TodayAlert[] = alerts.filter((a) => a.tone === "warn");
  const told: TodayAlert[] = alerts.filter((a) => !asksSomething(a));
  const canControl = !!me && !me.demo && can(me.role, "work.control");
  return { decisions, stuck: tasks?.stuck.cards ?? [], urgent, warns, told, quiet, canControl };
}

/** What waits for him: the shape the screens read. */
export type Needs = Awaited<ReturnType<typeof computeNeeds>>;
