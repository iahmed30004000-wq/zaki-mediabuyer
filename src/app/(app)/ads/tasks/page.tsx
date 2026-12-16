import { SlotCard } from "@/components/tasks/slots-strip";
import { viewsOf } from "@/core/task-slots";
import { isDemo } from "@/core/readiness";
import { currentCaller, requirePage } from "@/server/auth";
import { loadSlotView } from "@/server/task-slots";
import { withWhen } from "../../tasks/slot-when";

export const metadata = { title: "مهام الإعلانات" };
export const dynamic = "force-dynamic";

/** الإعلانات ← مهام الإعلانات (D307): the ads' own rounds, each in a slot of its own in the same shape as the tasks'. They are not in «المهام». */
export default async function AdsTasksPage() {
  await requirePage("ads.view");
  const caller = await currentCaller();
  const { slots, tasks } = await loadSlotView(!(isDemo(process.env) || caller?.demo));
  return (
    <div className="space-y-3">
      <p className="text-base text-fg-muted">جولات الإعلانات، كل وحدة بخانة لحالها. الخانة الفاضية بتضل فاضية لحد ما تنعمل مهمة بنفس رقمها أو مفتاحها.</p>
      <ul className="grid gap-2 md:grid-cols-2">
        {withWhen(viewsOf(slots.ads, tasks), new Date()).map((v) => (
          <li key={v.slot.id}>
            <SlotCard view={v} role={caller?.role} />
          </li>
        ))}
      </ul>
    </div>
  );
}
