import { Suspense } from "react";
import { GoalsSection } from "@/components/goals/goals-section";
import { MorningCard } from "@/components/home/morning-card";
import { NeedsSection, NumbersSection, ResultsSection, SectionSkeleton, UpcomingSection } from "@/components/home/home-sections";
import type { HomePlan } from "@/core/home";
import type { MorningCard as Morning } from "@/lib/today-view";

/**
 * The top of «لوحة التحكم» (LEGO PARITY · P4): the sections the old home page had, in its order — ناطرين قرارك · الأهداف · وين كنا وكيف صرنا · الجاي اليوم · آخر النتائج. (The «صباح الخير» card
 * comes first, and only the first time he opens the site after «نايم».) Every section loads behind its own skeleton, so a slow one never holds the others, and a role is given only the sections whose
 * screens it may open (`homePlan`). «كل الأرقام» is not drawn here: the numbers are the tab right under these sections. The running now and who is working are the office's (/office).
 */
export function DashboardTop({ plan, morning }: { plan: HomePlan; morning: Morning | null }) {
  return (
    <div className="space-y-6" data-tour="dash-top">
      {morning ? <MorningCard m={morning} /> : null}
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <NeedsSection plan={plan} />
      </Suspense>
      <Suspense fallback={null}>
        <GoalsSection where="home" />
      </Suspense>
      {plan.numbers ? (
        <Suspense fallback={<SectionSkeleton rows={1} />}>
          <NumbersSection plan={{ ...plan, numbersHref: null }} />
        </Suspense>
      ) : null}
      {plan.tasks ? (
        <div className="grid items-start gap-6 lg:grid-cols-2 lg:[&>*:only-child]:col-span-2">
          <Suspense fallback={null}>
            <UpcomingSection />
          </Suspense>
          <Suspense fallback={null}>
            <ResultsSection />
          </Suspense>
        </div>
      ) : null}
    </div>
  );
}
