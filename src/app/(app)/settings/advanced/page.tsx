import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ADVANCED_PAGES } from "@/lib/settings-nav";
import { DemoSwitch } from "@/components/settings/demo-switch";
import { FoldCard } from "@/components/settings/fold-card";
import { TaskMapPanel } from "@/components/settings/task-map-panel";
import { WorkerJobs } from "@/components/settings/worker-jobs";
import { workerJobsView } from "@/server/worker-jobs";
import { StepsImportPanel } from "@/components/settings/steps-import-panel";
import { can } from "@/core/roles";
import { isDemo } from "@/core/readiness";
import { currentCaller, requirePage } from "@/server/auth";
import { getSetting } from "@/server/settings";

export const metadata = { title: "متقدّم" };

/** الإعدادات ← متقدّم: اللي بتحتاجه قليل — التخصيص، الأتمتة والجدولة، الإدخال اليدوي، السجل، الدليل. */
export default async function AdvancedPage() {
  await requirePage("settings.view");
  const me = (await currentCaller())!;
  // the owner's switch for the sample numbers («وضع التجربة»): his alone, off by default; a dev server on the sample data shows it as on
  const owner = can(me.role, "owner_only") && !me.demo;
  const demoOn = owner ? isDemo(process.env) || (await getSetting("demo.enabled").catch(() => false)) === true : false;
  return (
    <div className="space-y-4">
    <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface-1">
      {ADVANCED_PAGES.map((p) => (
        <li key={p.href}>
          <Link href={p.href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-2">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-extrabold text-fg">{p.title}</span>
              <span className="block text-sm text-fg-muted">{p.line}</span>
            </span>
            <ChevronLeft className="size-5 shrink-0 text-fg-muted" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
    {owner && !demoOn ? (
      <>
        <FoldCard id="task-map" title="خريطة المهام المعتمدة" summary="الصق الخريطة، عاين، وبعدين نفّذ">
          <TaskMapPanel />
        </FoldCard>
        <FoldCard id="task-steps" title="خطوات المهام" summary="الصق مسودة الخطوات وعاينها قبل ما تنكتب">
          <StepsImportPanel />
        </FoldCard>
      </>
    ) : null}
    {owner ? (
      <FoldCard id="worker-jobs" title="شغل الموقع اللي بيمشي لحاله" summary="بطاقات الرئيسية، رسايل المساء، تقرير الليل، جدول البنك… طفّي اللي ما بدك ياه">
        <WorkerJobs initial={await workerJobsView()} />
      </FoldCard>
    ) : null}
    {owner ? <DemoSwitch initial={demoOn} /> : null}
    </div>
  );
}
