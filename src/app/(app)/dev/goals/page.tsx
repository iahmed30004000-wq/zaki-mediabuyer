import { notFound } from "next/navigation";
import { GoalsPanel } from "@/components/goals/goals-panel";
import { planFor, readGoal } from "@/core/goals";
import { starterCatalog } from "@/core/pieces";
import { can } from "@/core/roles";
import { currentCaller, requirePage } from "@/server/auth";
import type { GoalView } from "@/server/goals";

export const dynamic = "force-dynamic";
export const metadata = { title: "عيّنة الأهداف" };

const NOW = new Date("2026-12-02T09:00:00Z"); // a Wednesday, noon: half the week gone

function G(key: string, name: string, counts: string, target: number, reached: number | null, over: Partial<GoalView> = {}): GoalView {
  const period = over.period ?? "week";
  const reading = readGoal({ counts, target, period: period as never }, reached, NOW);
  return { id: key, key, name, counts, unit: null, target, period, scope: "all", ifBehind: "plan", ifBehindTask: null, enabled: true, order: 0, reading, source: counts === "likes" ? "counter" : "site", plan: reading.state === "behind" ? planFor({ name, counts, period }, reading) : null, ...over };
}

/** EXAMPLES for looking at the goal bars — the goals and numbers here are invented. The owner only; nothing here is saved. */
const SAMPLE: GoalView[] = [
  G("orders", "طلبات هالأسبوع", "ordersIn", 700, 180),
  G("likes", "لايك", "likes", 5000, 2600, { unit: "لايك" }),
  G("confirm", "نسبة التأكيد", "confirmRate", 70, 74, { period: "month" }),
  G("cost", "تكلفة الطلب", "costPerOrder", 5, null),
];

export default async function GoalsSamplePage() {
  await requirePage("owner_only");
  const caller = await currentCaller();
  if (!caller || !can(caller.role, "owner_only")) notFound();
  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-warn p-3 text-base font-semibold text-warn">عيّنة للشكل فقط — الأهداف والأرقام هون مخترعة وما بتتحفظ.</p>
      <GoalsPanel goals={SAMPLE} counters={["likes"]} tasks={[{ key: "sample-task", name: "مهمة عيّنة" }]} catalog={starterCatalog()} canEdit where="home" />
    </div>
  );
}
