import { Num } from "@/components/mb/num";
import type { MissedWeek } from "@/core/missed-week";

/** «فاتت هالأسبوع: N · منهم انعملت بعدين: M» — the counter that says whether the clock still lies (v7 · 1-A). Each number tells where it comes from. */
export function MissedWeekLine({ week }: { week: MissedWeek | null }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 text-base text-fg-muted">
      <span>
        فاتت هالأسبوع: <Num value={week ? week.missed : null} term="missedWeek" />
      </span>
      <span>
        منهم انعملت بعدين: <Num value={week ? week.doneLater : null} term="missedWeekDoneLater" />
      </span>
      <span>
        انتهت بلا قرار: <Num value={week ? week.endedNoDecision : null} term="endedNoDecisionWeek" />
      </span>
    </p>
  );
}
