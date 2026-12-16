import { notFound, redirect } from "next/navigation";
import { SlotCard } from "@/components/tasks/slots-strip";
import { BackLink } from "@/components/ui/back-link";
import { Card, CardBody } from "@/components/ui/card";
import { SLOT_STATE_AR, familyOf, hrefOfSlot, slotById, viewOf } from "@/core/task-slots";
import { isDemo } from "@/core/readiness";
import { currentCaller, requirePage } from "@/server/auth";
import { loadSlotView } from "@/server/task-slots";

export const metadata = { title: "خانة مهمة" };
export const dynamic = "force-dynamic";

/** The page of one slot (D306/D307): what it is, which family, and its state. A task that sits in the slot has its own page and this one leads there; an empty slot says so, and nothing is made or switched on from here. */
export default async function SlotPage({ params: paramsP }: { params: Promise<{ id: string }> }) {
  await requirePage("work.view");
  const { id } = await paramsP;
  const caller = await currentCaller();
  const { slots, tasks } = await loadSlotView(!(isDemo(process.env) || caller?.demo));
  const slot = slotById(id, slots.all);
  // the ads' rounds have their own page inside «الإعلانات»
  if (!slot || slot.family === "ads") notFound();
  const view = viewOf(slot, tasks);
  if (view.task) redirect(hrefOfSlot(view));
  const family = familyOf(slot.family);
  return (
    <div className="space-y-4">
      <BackLink href="/tasks">المهام</BackLink>
      <SlotCard view={view} link={false} />
      <Card>
        <CardBody className="space-y-2">
          <p className="text-base font-bold text-fg">{SLOT_STATE_AR[view.state]}</p>
          <p className="text-base text-fg-muted">{view.state === "unknown" ? "ما قدرنا نقرا المهام هلق، فما بنعرف إذا في مهمة بهالخانة. جرّب بعد شوي." : null}{view.state === "unknown" ? null : <>هاي خانة محجوزة لمهمة «{slot.name}»{family ? ` من عيلة «${family.name}»` : ""}. ما في مهمة شغّالة فيها: ما إلها جدول ولا نتايج لسا، وما بتشتغل لحالها.</>}</p>
          <p className="text-sm text-fg-muted">لما تنعمل مهمة {slot.key ? `مفتاحها ${slot.key}` : `بنفس الرقم${slot.number === null ? "" : ` (${slot.number})`}`} بتظهر هون وبتفتح صفحتها (شو هي · مين وإيمتى · آخر نتيجة · السجل · زر التشغيل والإطفاء).</p>
        </CardBody>
      </Card>
    </div>
  );
}
