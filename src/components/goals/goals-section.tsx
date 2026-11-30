import { GoalsPanel } from "./goals-panel";
import { can } from "@/core/roles";
import { currentCaller } from "@/server/auth";
import { db } from "@/server/db";
import { counterKeys, listGoals } from "@/server/goals";
import { loadPieceCatalog } from "@/server/lego";

/**
 * «أهدافنا» (LEGO · L8): a bar per goal at the top of the home and of «الأرقام» — how far we are, where we should be by now, what is needed a day. A goal counted in money is left out for a role without `money.view`.
 * Nothing known is «—», never zero. The owner adds and changes goals from here; the others only read them. With no goals and nobody who may add one, nothing is drawn.
 */
export async function GoalsSection({ where }: { where: "home" | "numbers" }) {
  const me = await currentCaller().catch(() => null);
  if (!me || !can(me.role, "work.view")) return null;
  const owner = can(me.role, "owner_only");
  const goals = await listGoals({ includeOff: owner }).catch(() => []);
  if (!goals.length && !owner) return null;
  const [counters, tasks, catalog] = owner
    ? await Promise.all([
        counterKeys().catch(() => []),
        db.workflow.findMany({ where: { archivedAt: null }, select: { key: true, name: true }, orderBy: { name: "asc" }, take: 200 }).catch(() => []),
        loadPieceCatalog(),
      ])
    : [[], [], null];
  return <GoalsPanel goals={goals} counters={counters} tasks={tasks} catalog={catalog} canEdit={owner} where={where} />;
}
