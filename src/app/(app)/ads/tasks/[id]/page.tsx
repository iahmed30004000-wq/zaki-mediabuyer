import { notFound, redirect } from "next/navigation";
import { SlotCard } from "@/components/tasks/slots-strip";
import { BackLink } from "@/components/ui/back-link";
import { Card, CardBody } from "@/components/ui/card";
import { isDemo } from "@/core/readiness";
import { canOpenPath } from "@/core/roles";
import { SLOT_STATE_AR, hrefOfSlot, slotById, viewOf } from "@/core/task-slots";
import { currentCaller, requirePage } from "@/server/auth";
import { loadSlotView } from "@/server/task-slots";

export const metadata = { title: "خانة مهمة إعلانات" };
export const dynamic = "force-dynamic";

/** The page of one slot of the ads' rounds (D307), inside «الإعلانات»: it says what the slot is and its state; a task that sits in it has its own page. Nothing is made or switched on from here. */
export default async function AdsSlotPage({ params: paramsP }: { params: Promise<{ id: string }> }) {
  await requirePage("ads.view");
  const { id } = await paramsP;
  const caller = await currentCaller();
  const { slots, tasks } = await loadSlotView(!(isDemo(process.env) || caller?.demo));
  const slot = slotById(id, slots.all);
  if (!slot || slot.family !== "ads") notFound();
  const view = viewOf(slot, tasks);
  // the task's page only when this role may open it (an ads-only role would meet a closed door): otherwise the slot says what it is
  if (view.task && (!caller || canOpenPath(caller.role, hrefOfSlot(view)))) redirect(hrefOfSlot(view));
  return (
    <div className="space-y-4">
      <BackLink href="/ads/tasks">مهام الإعلانات</BackLink>
      <SlotCard view={view} link={false} />
      <Card>
        <CardBody className="space-y-2">
          <p className="text-base font-bold text-fg">{SLOT_STATE_AR[view.state]}</p>
          <p className="text-base text-fg-muted">هاي خانة محجوزة لـ«{slot.name}». ما في مهمة شغّالة فيها: ما إلها جدول ولا نتايج لسا، وما بتشتغل لحالها.</p>
        </CardBody>
      </Card>
    </div>
  );
}
