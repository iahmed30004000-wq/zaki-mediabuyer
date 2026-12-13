import { Suspense } from "react";
import { MorningCard } from "@/components/home/morning-card";
import { HomeCardsSection, NumbersSection, RequestNotes, SectionSkeleton, TopStatus, UpcomingSection } from "@/components/home/home-sections";
import type { HomePlan } from "@/core/home";
import type { MorningCard as Morning } from "@/lib/today-view";

/**
 * The first screen of «لوحة التحكم» (D199), and nothing else: «صباح الخير» (only the first time he opens the site after «نايم») · ONE status bar with what needs attention · ONE line «بانتظار قرارك» ·
 * four small numbers (2 × 2) · the next three moments. Everything else is a folded section the page draws under it (`Fold`), not read until it is opened. Every section loads behind its own skeleton, so a
 * slow one never holds the others, and a role is given only the sections whose screens it may open (`homePlan`).
 */
export function DashboardTop({ plan, morning }: { plan: HomePlan; morning: Morning | null }) {
  return (
    <div className="min-w-0 space-y-4" data-tour="dash-top">
      {morning ? <MorningCard m={morning} /> : null}
      <Suspense fallback={null}>
        <RequestNotes />
      </Suspense>
      <Suspense fallback={<SectionSkeleton rows={2} />}>
        <TopStatus plan={plan} />
      </Suspense>
      {plan.numbers ? (
        <Suspense fallback={null}>
          <HomeCardsSection />
        </Suspense>
      ) : null}
      {plan.numbers ? (
        <Suspense fallback={<SectionSkeleton rows={2} />}>
          <NumbersSection plan={{ ...plan, numbersHref: null }} />
        </Suspense>
      ) : null}
      {plan.tasks ? (
        <Suspense fallback={null}>
          <UpcomingSection />
        </Suspense>
      ) : null}
    </div>
  );
}
