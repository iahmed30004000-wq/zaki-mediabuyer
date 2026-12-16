import { SlotCard } from "@/components/tasks/slots-strip";
import { ADS_SLOTS, viewsOf } from "@/core/task-slots";
import { isDemo } from "@/core/readiness";
import { currentCaller, requirePage } from "@/server/auth";
import { loadSlotTasks } from "@/server/task-slots";

export const metadata = { title: "مهام الإعلانات" };
export const dynamic = "force-dynamic";

/** الإعلانات ← مهام الإعلانات (D307): the ads' own rounds, each in a slot of its own in the same shape as the tasks'. They are not in «المهام». */
export default async function AdsTasksPage() {
  await requirePage("ads.view");
  const caller = await currentCaller();
  const tasks = isDemo(process.env) || caller?.demo ? [] : await loadSlotTasks().catch(() => null);
  return (
    <div className="space-y-3">
      <p className="text-base text-fg-muted">جولات الإعلانات، كل وحدة بخانة لحالها. الخانة الفاضية بتضل فاضية لحد ما تنعمل مهمة بنفس رقمها.</p>
      <ul className="grid gap-2 md:grid-cols-2">
        {viewsOf(ADS_SLOTS, tasks).map((v) => (
          <li key={v.slot.id}>
            <SlotCard view={v} role={caller?.role} />
          </li>
        ))}
      </ul>
    </div>
  );
}
